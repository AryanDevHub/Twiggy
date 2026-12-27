import { NextRequest, NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getCityCenter } from "@/lib/city-coords";
import { allowedVegTypesForDiet } from "@/lib/diet";
import { sanitizeDescription, validateDishForUser, validateRestaurantOpen } from "@/lib/policy";
import { prisma } from "@/lib/prisma";
import {
  fetchContextualWeather,
  getTimeOfDaySlot,
  getWeatherKeywordsForCategory,
} from "@/lib/weather-context";

export async function GET(req: NextRequest) {
  const user = await getAuthenticatedUser(req);
  if (!user) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const latParam = Number(searchParams.get("lat"));
  const lngParam = Number(searchParams.get("lng"));
  const hasGps =
    Number.isFinite(latParam) &&
    Number.isFinite(lngParam) &&
    Math.abs(latParam) <= 90 &&
    Math.abs(lngParam) <= 180;

  const fallbackCenter = getCityCenter(user.city);
  const lat = hasGps ? latParam : user.lat ?? fallbackCenter.lat;
  const lng = hasGps ? lngParam : user.lng ?? fallbackCenter.lng;

  const [weather, candidates] = await Promise.all([
    fetchContextualWeather(lat, lng),
    prisma.dish.findMany({
      where: {
        isAvailable: true,
        vegType: { in: allowedVegTypesForDiet(user.diet) },
        ...(user.diet === "jain" ? { jainFriendly: true } : {}),
        price: { lte: Math.max(user.budget, 200) },
        restaurant: {
          city: { equals: user.city, mode: "insensitive" },
          isOpen: true,
        },
      },
      include: { restaurant: true },
      orderBy: { rating: "desc" },
      take: 120,
    }),
  ]);

  const tzParam = searchParams.get("tz")?.trim() || "Asia/Kolkata";
  const timeSlot = getTimeOfDaySlot(new Date(), tzParam);
  const weatherRe = getWeatherKeywordsForCategory(weather.category);

  const safe = candidates
    .filter(
      (d) =>
        validateRestaurantOpen(d.restaurant).allowed &&
        validateDishForUser(d, user).allowed,
    )
    .map((d) => {
      const timeHit = timeSlot.keywordsRe.test(d.name);
      const weatherHit = weatherRe ? weatherRe.test(d.name) : false;
      const score = d.rating * 10 + (timeHit ? 18 : 0) + (weatherHit ? 22 : 0);
      const reasons: string[] = [];
      if (weatherHit && weather.available) {
        reasons.push(`Fits ${weather.category} weather (${Math.round(weather.temperatureC ?? 0)}°C)`);
      }
      if (timeHit) {
        reasons.push(timeSlot.rationale);
      }
      if (reasons.length === 0) {
        reasons.push(`Top-rated ${user.diet} match within ₹${user.budget}`);
      }
      return {
        dishId: d.id,
        name: sanitizeDescription(d.name),
        restaurantId: d.restaurantId,
        restaurantName: sanitizeDescription(d.restaurant.name),
        price: d.price,
        rating: d.rating,
        vegType: d.vegType,
        reason: reasons.join(" · "),
        score,
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 6);

  return NextResponse.json({
    city: user.city,
    locationSource: hasGps ? "gps" : "city_profile",
    timeSlot: { slot: timeSlot.slot, label: timeSlot.label },
    weather,
    recommendations: safe,
  });
}

import assert from "node:assert/strict";
import test from "node:test";
import { validateReviewEligibility } from "../src/lib/partner-auth";
import {
  computeReviewSummary,
  CreateReviewSchema,
  ReplyReviewSchema,
} from "../src/lib/reviews";

test("computeReviewSummary computes accurate distribution and excludes hidden reviews", () => {
  const summary = computeReviewSummary([
    { rating: 5 },
    { rating: 4 },
    { rating: 5 },
    { rating: 1, isHidden: true },
  ]);
  assert.equal(summary.totalReviews, 3);
  assert.equal(summary.averageRating, 4.7);
  assert.equal(summary.distribution[5], 2);
  assert.equal(summary.distribution[4], 1);
  assert.equal(summary.distribution[1], 0);
});

test("review schemas validate rating bounds and comment/reply lengths", () => {
  assert.equal(
    CreateReviewSchema.safeParse({ orderId: "ord_1", rating: 6, comment: "Great!" }).success,
    false,
  );
  assert.equal(
    CreateReviewSchema.safeParse({ orderId: "ord_1", rating: 5, comment: "ok" }).success,
    false,
  );
  assert.equal(
    CreateReviewSchema.safeParse({
      orderId: "ord_1",
      rating: 5,
      comment: "Fresh hot paneer and fast delivery!",
    }).success,
    true,
  );
  assert.equal(ReplyReviewSchema.safeParse({ reply: "x" }).success, false);
  assert.equal(
    ReplyReviewSchema.safeParse({ reply: "Thank you for dining with us!" }).success,
    true,
  );
});

test("validateReviewEligibility rejects undelivered, cross-user, and cross-restaurant orders", () => {
  assert.equal(
    validateReviewEligibility({
      orderUserId: "u1",
      reviewUserId: "u2",
      orderRestaurantId: "R001",
      reviewRestaurantId: "R001",
      orderStatus: "DELIVERED",
      rating: 5,
    }).valid,
    false,
  );
  assert.equal(
    validateReviewEligibility({
      orderUserId: "u1",
      reviewUserId: "u1",
      orderRestaurantId: "R001",
      reviewRestaurantId: "R001",
      orderStatus: "PREPARING",
      rating: 5,
    }).valid,
    false,
  );
  assert.equal(
    validateReviewEligibility({
      orderUserId: "u1",
      reviewUserId: "u1",
      orderRestaurantId: "R001",
      reviewRestaurantId: "R001",
      orderStatus: "DELIVERED",
      rating: 5,
    }).valid,
    true,
  );
});

export interface DemoCustomerOrderRecord {
  order_id: string;
  status:
    | "PLACED"
    | "CONFIRMED"
    | "ACCEPTED"
    | "PREPARING"
    | "READY_FOR_PICKUP"
    | "OUT_FOR_DELIVERY"
    | "HANDED_TO_RIDER"
    | "DELIVERED"
    | "CANCELLED";
  restaurant: { id: string; name: string };
  totalAmount: number;
  deliveryAddress: string;
  etaMinutes: number;
  remainingEtaMinutes: number;
  items: Array<{
    dishId: string;
    name: string;
    unitPrice: number;
    quantity: number;
    lineTotal: number;
  }>;
  createdAt: string;
  isDemoSimulated: true;
  statusHistory: Array<{ status: string; at: string }>;
}

export const DEMO_CUSTOMER_PROFILE = {
  name: "Aarav Sharma",
  email: "guest.customer@twiggy.demo",
  city: "Bengaluru",
  state: "Karnataka",
  diet: "veg" as const,
  allergens: ["peanut"] as string[],
  budget: 500,
  budgetRangeLabel: "₹250–₹500",
  fitnessGoal: "balanced" as const,
  savedAddresses: [
    { label: "Home", address: "12th Main, HAL 2nd Stage, Indiranagar, Bengaluru" },
    { label: "Work", address: "Koramangala 4th Block, 80 Feet Road, Bengaluru" },
  ],
  isSampleData: true as const,
};

export function buildDemoCustomerOrders(now = new Date()): DemoCustomerOrderRecord[] {
  const minsAgo = (m: number) => new Date(now.getTime() - m * 60_000).toISOString();
  const daysAgo = (d: number) => new Date(now.getTime() - d * 86_400_000).toISOString();

  return [
    {
      order_id: "DEMO-CUST-901",
      status: "PREPARING",
      restaurant: { id: "R001", name: "Bengaluru Spice House" },
      totalAmount: 428,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 26,
      remainingEtaMinutes: 18,
      items: [
        { dishId: "D0001", name: "Paneer Butter Masala", unitPrice: 240, quantity: 1, lineTotal: 240 },
        { dishId: "D0002", name: "Garlic Naan (2 pcs)", unitPrice: 120, quantity: 1, lineTotal: 120 },
      ],
      createdAt: minsAgo(8),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: minsAgo(8) },
        { status: "ACCEPTED", at: minsAgo(6) },
        { status: "PREPARING", at: minsAgo(4) },
      ],
    },
    {
      order_id: "DEMO-CUST-902",
      status: "READY_FOR_PICKUP",
      restaurant: { id: "R002", name: "Green Bowl Kitchen" },
      totalAmount: 365,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[1].address,
      etaMinutes: 22,
      remainingEtaMinutes: 9,
      items: [
        { dishId: "D0026", name: "Quinoa Avocado Power Bowl", unitPrice: 310, quantity: 1, lineTotal: 310 },
      ],
      createdAt: minsAgo(15),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: minsAgo(15) },
        { status: "ACCEPTED", at: minsAgo(13) },
        { status: "PREPARING", at: minsAgo(10) },
        { status: "READY_FOR_PICKUP", at: minsAgo(2) },
      ],
    },
    {
      order_id: "DEMO-CUST-903",
      status: "PLACED",
      restaurant: { id: "R003", name: "Wok Express" },
      totalAmount: 312,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 28,
      remainingEtaMinutes: 27,
      items: [
        { dishId: "D0051", name: "Veg Hakka Noodles", unitPrice: 250, quantity: 1, lineTotal: 250 },
      ],
      createdAt: minsAgo(1),
      isDemoSimulated: true,
      statusHistory: [{ status: "PLACED", at: minsAgo(1) }],
    },
    {
      order_id: "DEMO-CUST-904",
      status: "ACCEPTED",
      restaurant: { id: "R004", name: "Pizza Junction" },
      totalAmount: 470,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 30,
      remainingEtaMinutes: 25,
      items: [
        { dishId: "D0076", name: "Margherita Wood-Fired Pizza", unitPrice: 399, quantity: 1, lineTotal: 399 },
      ],
      createdAt: minsAgo(5),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: minsAgo(5) },
        { status: "ACCEPTED", at: minsAgo(3) },
      ],
    },
    {
      order_id: "DEMO-CUST-905",
      status: "DELIVERED",
      restaurant: { id: "R005", name: "Dosa Darbar" },
      totalAmount: 284,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 20,
      remainingEtaMinutes: 0,
      items: [
        { dishId: "D0101", name: "Ghee Roast Masala Dosa", unitPrice: 140, quantity: 1, lineTotal: 140 },
        { dishId: "D0102", name: "Filter Coffee", unitPrice: 80, quantity: 1, lineTotal: 80 },
      ],
      createdAt: daysAgo(1),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: daysAgo(1) },
        { status: "DELIVERED", at: daysAgo(1) },
      ],
    },
    {
      order_id: "DEMO-CUST-906",
      status: "DELIVERED",
      restaurant: { id: "R006", name: "Protein Plate" },
      totalAmount: 440,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[1].address,
      etaMinutes: 24,
      remainingEtaMinutes: 0,
      items: [
        { dishId: "D0126", name: "Soya & Paneer High-Protein Bowl", unitPrice: 360, quantity: 1, lineTotal: 360 },
      ],
      createdAt: daysAgo(2),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: daysAgo(2) },
        { status: "DELIVERED", at: daysAgo(2) },
      ],
    },
    {
      order_id: "DEMO-CUST-907",
      status: "DELIVERED",
      restaurant: { id: "R001", name: "Bengaluru Spice House" },
      totalAmount: 390,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 27,
      remainingEtaMinutes: 0,
      items: [
        { dishId: "D0003", name: "Dal Tadka Combo", unitPrice: 310, quantity: 1, lineTotal: 310 },
      ],
      createdAt: daysAgo(4),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: daysAgo(4) },
        { status: "DELIVERED", at: daysAgo(4) },
      ],
    },
    {
      order_id: "DEMO-CUST-908",
      status: "CANCELLED",
      restaurant: { id: "R003", name: "Wok Express" },
      totalAmount: 295,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[1].address,
      etaMinutes: 30,
      remainingEtaMinutes: 0,
      items: [
        { dishId: "D0052", name: "Crispy Chilli Baby Corn", unitPrice: 230, quantity: 1, lineTotal: 230 },
      ],
      createdAt: daysAgo(6),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: daysAgo(6) },
        { status: "CANCELLED", at: daysAgo(6) },
      ],
    },
    {
      order_id: "DEMO-CUST-909",
      status: "DELIVERED",
      restaurant: { id: "R002", name: "Green Bowl Kitchen" },
      totalAmount: 345,
      deliveryAddress: DEMO_CUSTOMER_PROFILE.savedAddresses[0].address,
      etaMinutes: 22,
      remainingEtaMinutes: 0,
      items: [
        { dishId: "D0027", name: "Mediterranean Chickpea Salad", unitPrice: 280, quantity: 1, lineTotal: 280 },
      ],
      createdAt: daysAgo(9),
      isDemoSimulated: true,
      statusHistory: [
        { status: "PLACED", at: daysAgo(9) },
        { status: "DELIVERED", at: daysAgo(9) },
      ],
    },
  ];
}

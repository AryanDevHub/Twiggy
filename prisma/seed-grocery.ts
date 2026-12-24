import { GroceryCategory, CouponDiscountType, CouponScope, PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Clean curated Unsplash photography grouped strictly by grocery category
const IMG = {
  veg: "https://images.unsplash.com/photo-1540420773420-3366772f4999?w=600&auto=format&fit=crop&q=80",
  potato: "https://images.unsplash.com/photo-1518977676601-b53f82aba655?w=600&auto=format&fit=crop&q=80",
  tomato: "https://images.unsplash.com/photo-1592924357228-91a4daadcfea?w=600&auto=format&fit=crop&q=80",
  onion: "https://images.unsplash.com/photo-1618512496248-a07fe83aa8cb?w=600&auto=format&fit=crop&q=80",
  peas: "https://images.unsplash.com/photo-1587735243615-c03f25aaff15?w=600&auto=format&fit=crop&q=80",
  herbs: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=600&auto=format&fit=crop&q=80",
  fruits: "https://images.unsplash.com/photo-1619566636858-adf3ef46400b?w=600&auto=format&fit=crop&q=80",
  dairy: "https://images.unsplash.com/photo-1550583724-b2692b85b150?w=600&auto=format&fit=crop&q=80",
  bakery: "https://images.unsplash.com/photo-1509440159596-0249088772ff?w=600&auto=format&fit=crop&q=80",
  grains: "https://images.unsplash.com/photo-1586201375761-83865001e31c?w=600&auto=format&fit=crop&q=80",
  spices: "https://images.unsplash.com/photo-1596040033229-a9821ebd058d?w=600&auto=format&fit=crop&q=80",
  oil: "https://images.unsplash.com/photo-1474979266404-7eaacbcd87c5?w=600&auto=format&fit=crop&q=80",
  pulses: "https://images.unsplash.com/photo-1515543904379-3d757afe72e4?w=600&auto=format&fit=crop&q=80",
  snacks: "https://images.unsplash.com/photo-1621939514649-280e2ee25f60?w=600&auto=format&fit=crop&q=80",
  beverages: "https://images.unsplash.com/photo-1544145945-f90425340c7e?w=600&auto=format&fit=crop&q=80",
  eggs: "https://images.unsplash.com/photo-1506976785307-8732e854ad03?w=600&auto=format&fit=crop&q=80",
  rtc: "https://images.unsplash.com/photo-1551462147-ff29053bfc14?w=600&auto=format&fit=crop&q=80",
};

interface SeedProduct {
  id: string;
  name: string;
  category: GroceryCategory;
  description: string;
  imageUrl: string;
  unit: string;
  pricePaise: number;
  originalPricePaise?: number;
  stockQty: number;
  isAvailable?: boolean;
  isFeatured?: boolean;
  keywords: string[];
}

const PRODUCTS: SeedProduct[] = [
  // 1. Vegetables (10)
  { id: "G001", name: "Fresh Farm Potatoes (Aloo)", category: "vegetables", description: "Firm, clean potatoes ideal for curries, fries, and samosa stuffing.", imageUrl: IMG.potato, unit: "1 kg", pricePaise: 3800, originalPricePaise: 4500, stockQty: 40, isFeatured: true, keywords: ["potato", "potatoes", "aloo", "samosa"] },
  { id: "G002", name: "Hybrid Red Tomatoes", category: "vegetables", description: "Juicy, ripe red tomatoes for gravies, salads, and sauces.", imageUrl: IMG.tomato, unit: "500 g", pricePaise: 2900, stockQty: 35, isFeatured: true, keywords: ["tomato", "tomatoes", "tamatar", "pasta", "gravy"] },
  { id: "G003", name: "Fresh Onions (Pyaz)", category: "vegetables", description: "Crisp red onions for everyday Indian tadka and salads.", imageUrl: IMG.onion, unit: "1 kg", pricePaise: 4200, stockQty: 45, keywords: ["onion", "onions", "pyaz"] },
  { id: "G004", name: "Green Peas (Matar)", category: "vegetables", description: "Sweet shelled green peas great for samosas, pulao, and matar paneer.", imageUrl: IMG.peas, unit: "500 g", pricePaise: 6500, originalPricePaise: 7800, stockQty: 25, isFeatured: true, keywords: ["green peas", "peas", "matar", "samosa"] },
  { id: "G005", name: "Fresh Coriander Bunch (Dhaniya)", category: "vegetables", description: "Aromatic green coriander leaves for garnish and chutneys.", imageUrl: IMG.herbs, unit: "100 g", pricePaise: 1500, stockQty: 30, isFeatured: true, keywords: ["coriander", "fresh coriander", "dhaniya", "cilantro", "samosa"] },
  { id: "G006", name: "Green Chillies", category: "vegetables", description: "Spicy fresh green chillies for tempering and chutneys.", imageUrl: IMG.veg, unit: "100 g", pricePaise: 1800, stockQty: 30, keywords: ["chilli", "green chilli", "mirch", "spicy"] },
  { id: "G007", name: "Fresh Ginger (Adrak)", category: "vegetables", description: "Fragrant whole ginger root for tea, tadka, and curries.", imageUrl: IMG.veg, unit: "200 g", pricePaise: 3200, stockQty: 28, keywords: ["ginger", "adrak", "chai"] },
  { id: "G008", name: "Garlic Bulbs (Lahsun)", category: "vegetables", description: "Pungent whole garlic bulbs for pastas, stir-fries, and dals.", imageUrl: IMG.veg, unit: "200 g", pricePaise: 4800, stockQty: 25, keywords: ["garlic", "lahsun", "pasta"] },
  { id: "G009", name: "Baby Spinach (Palak)", category: "vegetables", description: "Tender washed spinach leaves for dal palak and smoothies.", imageUrl: IMG.veg, unit: "250 g", pricePaise: 3500, stockQty: 20, keywords: ["spinach", "palak", "greens"] },
  { id: "G010", name: "Capsicum (Green Bell Pepper)", category: "vegetables", description: "Crisp green capsicum for paneer tikka, pasta, and fried rice.", imageUrl: IMG.veg, unit: "500 g", pricePaise: 4600, stockQty: 22, keywords: ["capsicum", "bell pepper", "shimla mirch"] },

  // 2. Fruits (7)
  { id: "G011", name: "Robusta Bananas", category: "fruits", description: "Naturally sweet ripe bananas — ideal pre-workout energy.", imageUrl: IMG.fruits, unit: "6 pcs", pricePaise: 4500, stockQty: 35, isFeatured: true, keywords: ["banana", "bananas", "kela", "pre-workout"] },
  { id: "G012", name: "Kashmiri Apples", category: "fruits", description: "Crisp and juicy red apples packed fresh.", imageUrl: IMG.fruits, unit: "4 pcs (600 g)", pricePaise: 14500, originalPricePaise: 16500, stockQty: 22, keywords: ["apple", "apples", "seb"] },
  { id: "G013", name: "Fresh Lemons (Nimbu)", category: "fruits", description: "Tangy yellow lemons for chaat, dal, and lemon water.", imageUrl: IMG.fruits, unit: "6 pcs", pricePaise: 2400, stockQty: 40, keywords: ["lemon", "lime", "nimbu"] },
  { id: "G014", name: "Nagpur Oranges", category: "fruits", description: "Sweet citrus oranges rich in vitamin C.", imageUrl: IMG.fruits, unit: "1 kg", pricePaise: 9900, stockQty: 18, keywords: ["orange", "oranges", "santra"] },
  { id: "G015", name: "Seedless Green Grapes", category: "fruits", description: "Crisp, chilled table grapes ready to snack.", imageUrl: IMG.fruits, unit: "500 g", pricePaise: 8500, stockQty: 16, keywords: ["grapes", "angoor"] },
  { id: "G016", name: "Pomegranate (Anar)", category: "fruits", description: "Ruby-red sweet pomegranates for raita and bowls.", imageUrl: IMG.fruits, unit: "2 pcs", pricePaise: 11500, stockQty: 15, keywords: ["pomegranate", "anar"] },
  { id: "G017", name: "Ripe Papaya", category: "fruits", description: "Fresh sweet papaya — light and soothing on the stomach.", imageUrl: IMG.fruits, unit: "1 pc (~800 g)", pricePaise: 5500, stockQty: 14, keywords: ["papaya", "papita"] },

  // 3. Dairy & Paneer (8)
  { id: "G018", name: "Malai Fresh Paneer", category: "dairy_paneer", description: "Soft cottage cheese cubes rich in protein.", imageUrl: IMG.dairy, unit: "200 g", pricePaise: 9200, originalPricePaise: 10500, stockQty: 30, isFeatured: true, keywords: ["paneer", "cottage cheese", "protein"] },
  { id: "G019", name: "Full Cream Fresh Milk", category: "dairy_paneer", description: "Pasteurized farm-fresh full cream milk.", imageUrl: IMG.dairy, unit: "1 L", pricePaise: 6800, stockQty: 40, keywords: ["milk", "doodh", "dairy"] },
  { id: "G020", name: "Toned Low-Fat Milk", category: "dairy_paneer", description: "Light toned milk for coffee, oats, and protein shakes.", imageUrl: IMG.dairy, unit: "1 L", pricePaise: 5600, stockQty: 35, keywords: ["toned milk", "low fat milk", "milk"] },
  { id: "G021", name: "Thick Homestyle Curd (Dahi)", category: "dairy_paneer", description: "Creamy set curd ideal for raita, kadhi, and cooling meals.", imageUrl: IMG.dairy, unit: "400 g", pricePaise: 4200, stockQty: 28, keywords: ["curd", "dahi", "yogurt"] },
  { id: "G022", name: "Salted Creamery Butter", category: "dairy_paneer", description: "Classic rich butter for pav bhaji, toast, and makhani gravies.", imageUrl: IMG.dairy, unit: "100 g", pricePaise: 6000, stockQty: 30, keywords: ["butter", "makkhan", "makhani"] },
  { id: "G023", name: "Cheddar & Mozzarella Blend Cheese", category: "dairy_paneer", description: "Melting diced cheese for pasta, sandwiches, and pizza.", imageUrl: IMG.dairy, unit: "200 g", pricePaise: 13500, originalPricePaise: 15500, stockQty: 24, keywords: ["cheese", "mozzarella", "cheddar", "pasta", "pizza"] },
  { id: "G024", name: "Fresh Cooking Cream", category: "dairy_paneer", description: "Smooth dairy cream for butter masala and creamy sauces.", imageUrl: IMG.dairy, unit: "250 ml", pricePaise: 7200, stockQty: 20, keywords: ["cream", "malai", "fresh cream"] },
  { id: "G025", name: "High-Protein Greek Yogurt", category: "dairy_paneer", description: "Thick strained plain Greek yogurt with zero added sugar.", imageUrl: IMG.dairy, unit: "200 g", pricePaise: 8500, stockQty: 0, isAvailable: false, keywords: ["greek yogurt", "yogurt", "protein"] },

  // 4. Bakery (6)
  { id: "G026", name: "Whole Wheat Sandwich Bread", category: "bakery", description: "Soft brown whole-wheat loaf, zero trans fat.", imageUrl: IMG.bakery, unit: "400 g", pricePaise: 4800, stockQty: 25, keywords: ["bread", "brown bread", "wheat bread"] },
  { id: "G027", name: "Soft Pav Buns (Mumbai Style)", category: "bakery", description: "Fresh fluffy pav buns for pav bhaji and vada pav.", imageUrl: IMG.bakery, unit: "6 pcs", pricePaise: 3200, stockQty: 24, keywords: ["pav", "bun", "pav bhaji", "vada pav"] },
  { id: "G028", name: "Classic Burger Buns", category: "bakery", description: "Sesame-topped soft burger buns.", imageUrl: IMG.bakery, unit: "4 pcs", pricePaise: 4000, stockQty: 20, keywords: ["burger bun", "bun", "buns"] },
  { id: "G029", name: "Multigrain Sourdough Loaf", category: "bakery", description: "Artisanal crusty loaf with roasted flax and sunflower seeds.", imageUrl: IMG.bakery, unit: "350 g", pricePaise: 11000, stockQty: 12, keywords: ["sourdough", "multigrain", "bread"] },
  { id: "G030", name: "Garlic Butter Breadsticks", category: "bakery", description: "Ready-to-toast herb garlic breadsticks.", imageUrl: IMG.bakery, unit: "150 g", pricePaise: 6500, stockQty: 18, keywords: ["garlic bread", "breadsticks"] },
  { id: "G031", name: "Wheat Tortilla Wraps", category: "bakery", description: "Soft flexible wraps for paneer tikka rolls and burritos.", imageUrl: IMG.bakery, unit: "6 pcs", pricePaise: 9500, stockQty: 20, keywords: ["wrap", "wraps", "tortilla", "roll"] },

  // 5. Grains, Rice & Flour (8)
  { id: "G032", name: "Refined All-Purpose Flour (Maida)", category: "grains_rice_flour", description: "Finely milled maida for crisp samosa pastry, bhatura, and baking.", imageUrl: IMG.grains, unit: "500 g", pricePaise: 3200, originalPricePaise: 3800, stockQty: 45, isFeatured: true, keywords: ["flour", "all-purpose flour", "maida", "samosa", "baking"] },
  { id: "G033", name: "Chakki Fresh Whole Wheat Atta", category: "grains_rice_flour", description: "100% MP sharbati whole wheat flour for soft rotis.", imageUrl: IMG.grains, unit: "5 kg", pricePaise: 24500, originalPricePaise: 28000, stockQty: 22, keywords: ["atta", "wheat flour", "roti", "flour"] },
  { id: "G034", name: "Aged Basmati Rice", category: "grains_rice_flour", description: "Long-grain aromatic basmati ideal for biryani and pulao.", imageUrl: IMG.grains, unit: "1 kg", pricePaise: 13800, originalPricePaise: 16500, stockQty: 30, isFeatured: true, keywords: ["rice", "basmati", "biryani", "pulao"] },
  { id: "G035", name: "Sona Masoori Daily Rice", category: "grains_rice_flour", description: "Light everyday rice for khichdi, curd rice, and dal chawal.", imageUrl: IMG.grains, unit: "1 kg", pricePaise: 7800, stockQty: 32, keywords: ["rice", "sona masoori", "khichdi"] },
  { id: "G036", name: "Thick Flattened Rice (Poha)", category: "grains_rice_flour", description: "Clean thick poha flakes for quick breakfast poha.", imageUrl: IMG.grains, unit: "500 g", pricePaise: 4200, stockQty: 26, keywords: ["poha", "aval", "breakfast"] },
  { id: "G037", name: "Roasted Semolina (Suji / Rava)", category: "grains_rice_flour", description: "Coarse suji for upma, halwa, and crispy dosas.", imageUrl: IMG.grains, unit: "500 g", pricePaise: 3600, stockQty: 28, keywords: ["suji", "rava", "semolina", "upma"] },
  { id: "G038", name: "Rolled Whole Grain Oats", category: "grains_rice_flour", description: "High-fibre rolled oats for pre-workout bowls and overnight oats.", imageUrl: IMG.grains, unit: "500 g", pricePaise: 10900, stockQty: 25, keywords: ["oats", "breakfast", "pre-workout"] },
  { id: "G039", name: "Besan (Gram Flour)", category: "grains_rice_flour", description: "Pure chana dal flour for pakoras, chilla, and kadhi.", imageUrl: IMG.grains, unit: "500 g", pricePaise: 5800, stockQty: 28, keywords: ["besan", "gram flour", "chilla"] },

  // 6. Spices & Masalas (10)
  { id: "G040", name: "Whole Ajwain (Carom Seeds)", category: "spices_masalas", description: "Aromatic carom seeds essential for authentic samosa pastry dough.", imageUrl: IMG.spices, unit: "100 g", pricePaise: 4800, stockQty: 35, isFeatured: true, keywords: ["ajwain", "carom", "carom seeds", "samosa"] },
  { id: "G041", name: "Whole Cumin Seeds (Jeera)", category: "spices_masalas", description: "Earthy whole cumin seeds for tempering dals, curries, and samosa filling.", imageUrl: IMG.spices, unit: "100 g", pricePaise: 6200, stockQty: 35, isFeatured: true, keywords: ["cumin", "cumin seeds", "jeera", "samosa"] },
  { id: "G042", name: "Royal Garam Masala Powder", category: "spices_masalas", description: "Balanced blend of roasted Indian whole spices.", imageUrl: IMG.spices, unit: "100 g", pricePaise: 7800, originalPricePaise: 9000, stockQty: 30, isFeatured: true, keywords: ["garam masala", "masala", "samosa", "curry"] },
  { id: "G043", name: "Pure Turmeric Powder (Haldi)", category: "spices_masalas", description: "High-curcumin vibrant turmeric powder.", imageUrl: IMG.spices, unit: "200 g", pricePaise: 5400, stockQty: 35, isFeatured: true, keywords: ["turmeric", "haldi", "samosa", "spice"] },
  { id: "G044", name: "Fresh Ginger-Garlic Paste", category: "spices_masalas", description: "Ready-to-cook smooth paste of fresh ginger and garlic.", imageUrl: IMG.spices, unit: "200 g", pricePaise: 4500, originalPricePaise: 5200, stockQty: 35, isFeatured: true, keywords: ["ginger-garlic paste", "ginger garlic", "paste", "samosa"] },
  { id: "G045", name: "Kashmiri Red Chilli Powder", category: "spices_masalas", description: "Rich crimson colour with mild-medium heat.", imageUrl: IMG.spices, unit: "100 g", pricePaise: 8200, stockQty: 30, keywords: ["red chilli", "chilli powder", "mirch", "kashmiri"] },
  { id: "G046", name: "Coriander Powder (Dhaniya)", category: "spices_masalas", description: "Freshly ground aromatic coriander seed powder.", imageUrl: IMG.spices, unit: "200 g", pricePaise: 5200, stockQty: 30, keywords: ["coriander powder", "dhaniya powder"] },
  { id: "G047", name: "Chatpata Chaat Masala", category: "spices_masalas", description: "Tangy spice mix for chaat, fruits, and snacks.", imageUrl: IMG.spices, unit: "100 g", pricePaise: 5600, stockQty: 26, keywords: ["chaat masala", "tangy"] },
  { id: "G048", name: "Iodised Table Salt", category: "spices_masalas", description: "Free-flowing pure cooking salt.", imageUrl: IMG.spices, unit: "1 kg", pricePaise: 2800, stockQty: 60, keywords: ["salt", "namak"] },
  { id: "G049", name: "Italian Oregano & Chilli Flakes", category: "spices_masalas", description: "Dual seasoning pack for pasta and pizza.", imageUrl: IMG.spices, unit: "60 g", pricePaise: 7400, stockQty: 22, keywords: ["oregano", "chilli flakes", "pasta", "pizza"] },

  // 7. Cooking Oils (5)
  { id: "G050", name: "Extra Virgin Olive Oil", category: "cooking_oils", description: "Cold-pressed olive oil ideal for baking samosas, pasta, and salads.", imageUrl: IMG.oil, unit: "500 ml", pricePaise: 49900, originalPricePaise: 59900, stockQty: 18, isFeatured: true, keywords: ["olive oil", "oil", "cooking oil", "samosa", "pasta"] },
  { id: "G051", name: "Refined Sunflower Cooking Oil", category: "cooking_oils", description: "Light everyday cooking oil with high smoke point.", imageUrl: IMG.oil, unit: "1 L", pricePaise: 15500, stockQty: 30, keywords: ["cooking oil", "sunflower oil", "oil", "samosa"] },
  { id: "G052", name: "Kachi Ghani Mustard Oil", category: "cooking_oils", description: "Bold cold-pressed mustard oil for North Indian dishes.", imageUrl: IMG.oil, unit: "1 L", pricePaise: 18500, stockQty: 24, keywords: ["mustard oil", "sarson", "oil"] },
  { id: "G053", name: "Pure Cow Desi Ghee", category: "cooking_oils", description: "Granular aromatic ghee for dal tadka, khichdi, and sweets.", imageUrl: IMG.oil, unit: "500 ml", pricePaise: 34500, stockQty: 20, keywords: ["ghee", "desi ghee"] },
  { id: "G054", name: "Cold-Pressed Virgin Coconut Oil", category: "cooking_oils", description: "Unrefined coconut oil for South Indian cooking.", imageUrl: IMG.oil, unit: "500 ml", pricePaise: 26500, stockQty: 16, keywords: ["coconut oil", "oil"] },

  // 8. Pulses & Legumes (6)
  { id: "G055", name: "Unpolished Toor Dal (Arhar)", category: "pulses_legumes", description: "Protein-rich yellow split pigeon peas for everyday dal & sambar.", imageUrl: IMG.pulses, unit: "1 kg", pricePaise: 17500, stockQty: 30, keywords: ["toor dal", "arhar", "dal", "sambar"] },
  { id: "G056", name: "Yellow Moong Dal (Split)", category: "pulses_legumes", description: "Light, easy-to-digest yellow moong dal ideal for khichdi.", imageUrl: IMG.pulses, unit: "500 g", pricePaise: 8200, stockQty: 30, keywords: ["moong dal", "khichdi", "dal"] },
  { id: "G057", name: "Chana Dal", category: "pulses_legumes", description: "Nutty split Bengal gram for tadka and snacks.", imageUrl: IMG.pulses, unit: "500 g", pricePaise: 6800, stockQty: 25, keywords: ["chana dal", "dal"] },
  { id: "G058", name: "Kashmiri Red Rajma", category: "pulses_legumes", description: "Rich red kidney beans for classic rajma chawal.", imageUrl: IMG.pulses, unit: "500 g", pricePaise: 9600, stockQty: 22, keywords: ["rajma", "kidney beans"] },
  { id: "G059", name: "Kabuli Chana (Chickpeas)", category: "pulses_legumes", description: "Large white chickpeas for chole and salads.", imageUrl: IMG.pulses, unit: "500 g", pricePaise: 8800, stockQty: 24, keywords: ["chana", "chickpeas", "chole"] },
  { id: "G060", name: "Whole Black Urad Dal", category: "pulses_legumes", description: "Creamy whole urad dal for slow-cooked dal makhani.", imageUrl: IMG.pulses, unit: "500 g", pricePaise: 9200, stockQty: 20, keywords: ["urad dal", "dal makhani"] },

  // 9. Snacks (7)
  { id: "G061", name: "Roasted Salted Makhana", category: "snacks", description: "Light crunchy fox nuts — guilt-free evening snack.", imageUrl: IMG.snacks, unit: "100 g", pricePaise: 11500, originalPricePaise: 13500, stockQty: 25, keywords: ["makhana", "fox nuts", "snack"] },
  { id: "G062", name: "Classic Salted Potato Chips", category: "snacks", description: "Thin crispy kettle-style salted chips.", imageUrl: IMG.snacks, unit: "90 g", pricePaise: 3000, stockQty: 40, keywords: ["chips", "potato chips", "snack"] },
  { id: "G063", name: "Aloo Bhujia Namkeen", category: "snacks", description: "Crispy spicy potato sev great with chai.", imageUrl: IMG.snacks, unit: "200 g", pricePaise: 5800, stockQty: 35, keywords: ["bhujia", "namkeen", "chai"] },
  { id: "G064", name: "California Roasted Almonds", category: "snacks", description: "Crunchy nutrient-dense raw almonds.", imageUrl: IMG.snacks, unit: "200 g", pricePaise: 22500, stockQty: 20, keywords: ["almonds", "badam", "nuts", "tree_nut"] },
  { id: "G065", name: "Dark Chocolate Oat Cookies", category: "snacks", description: "Crisp whole-oat cookies with dark cocoa chips.", imageUrl: IMG.snacks, unit: "150 g", pricePaise: 7500, stockQty: 22, keywords: ["cookies", "chocolate", "biscuit"] },
  { id: "G066", name: "Roasted Peanut Masala", category: "snacks", description: "Crunchy spiced roasted peanuts for tea time.", imageUrl: IMG.snacks, unit: "200 g", pricePaise: 6200, stockQty: 30, keywords: ["peanuts", "peanut", "singdana"] },
  { id: "G067", name: "Multigrain Pita Chips", category: "snacks", description: "Baked crunchy pita triangles for dips & hummus.", imageUrl: IMG.snacks, unit: "120 g", pricePaise: 9500, stockQty: 18, keywords: ["pita", "chips", "snack"] },

  // 10. Beverages (6)
  { id: "G068", name: "Assam Masala Chai Tea Leaves", category: "beverages", description: "Strong aromatic CTC tea blended with cardamom & ginger.", imageUrl: IMG.beverages, unit: "250 g", pricePaise: 14500, stockQty: 28, keywords: ["chai", "tea", "masala chai"] },
  { id: "G069", name: "South Indian Filter Coffee Powder", category: "beverages", description: "80:20 roasted coffee-chicory blend.", imageUrl: IMG.beverages, unit: "200 g", pricePaise: 16500, stockQty: 22, keywords: ["coffee", "filter coffee"] },
  { id: "G070", name: "Tender Coconut Water", category: "beverages", description: "Naturally hydrating unsweetened coconut water.", imageUrl: IMG.beverages, unit: "1 L", pricePaise: 9800, stockQty: 24, keywords: ["coconut water", "electrolyte", "drink"] },
  { id: "G071", name: "Classic Cold Coffee Bottle", category: "beverages", description: "Chilled creamy cold coffee ready to sip.", imageUrl: IMG.beverages, unit: "200 ml", pricePaise: 4500, stockQty: 30, keywords: ["cold coffee", "coffee", "drink"] },
  { id: "G072", name: "Sparkling Lemon Soda", category: "beverages", description: "Refreshing zero-sugar sparkling nimbu soda.", imageUrl: IMG.beverages, unit: "300 ml", pricePaise: 3500, stockQty: 36, keywords: ["soda", "lemon", "drink"] },
  { id: "G073", name: "Green Tea Bags (Tulsi Ginger)", category: "beverages", description: "Soothing antioxidant herbal green tea sachets.", imageUrl: IMG.beverages, unit: "25 bags", pricePaise: 16000, stockQty: 20, keywords: ["green tea", "tea", "tulsi", "ginger"] },

  // 11. Eggs & Protein (6)
  { id: "G074", name: "Farm-Fresh Brown Eggs", category: "eggs_protein", description: "High-protein cage-free brown eggs.", imageUrl: IMG.eggs, unit: "6 pcs", pricePaise: 6600, stockQty: 30, keywords: ["egg", "eggs", "protein"] },
  { id: "G075", name: "White Table Eggs (Pack of 12)", category: "eggs_protein", description: "Fresh quality-checked white eggs.", imageUrl: IMG.eggs, unit: "12 pcs", pricePaise: 9600, stockQty: 28, keywords: ["egg", "eggs", "protein"] },
  { id: "G076", name: "Firm Organic Tofu Block", category: "eggs_protein", description: "Plant-based protein block ideal for stir-fries and curries.", imageUrl: IMG.dairy, unit: "200 g", pricePaise: 7800, stockQty: 20, keywords: ["tofu", "soy", "protein", "veg"] },
  { id: "G077", name: "High-Protein Soya Chunks", category: "eggs_protein", description: "52% protein soya chunks for pulao and curries.", imageUrl: IMG.pulses, unit: "200 g", pricePaise: 5200, stockQty: 32, keywords: ["soya", "soy", "soya chunks", "protein"] },
  { id: "G078", name: "Unsweetened Creamy Peanut Butter", category: "eggs_protein", description: "100% roasted peanuts, zero added sugar or palm oil.", imageUrl: IMG.snacks, unit: "350 g", pricePaise: 19500, stockQty: 20, keywords: ["peanut butter", "peanut", "protein"] },
  { id: "G079", name: "Roasted Chickpea Protein Mix", category: "eggs_protein", description: "Crunchy spiced chana post-workout snack pack.", imageUrl: IMG.pulses, unit: "150 g", pricePaise: 6800, stockQty: 24, keywords: ["chickpea", "protein", "post-workout"] },

  // 12. Ready-to-Cook (6)
  { id: "G080", name: "Durum Wheat Penne Pasta", category: "ready_to_cook", description: "Al-dente semolina penne pasta for arrabbiata or white sauce.", imageUrl: IMG.rtc, unit: "500 g", pricePaise: 11500, originalPricePaise: 13500, stockQty: 30, isFeatured: true, keywords: ["pasta", "penne", "arrabbiata", "italian"] },
  { id: "G081", name: "Arrabbiata Tomato Pasta Sauce", category: "ready_to_cook", description: "Chunky garlic, basil, and chilli tomato pasta sauce.", imageUrl: IMG.tomato, unit: "350 g", pricePaise: 14500, stockQty: 24, keywords: ["pasta sauce", "arrabbiata", "tomato sauce", "pasta"] },
  { id: "G082", name: "Instant Masala Noodles", category: "ready_to_cook", description: "Classic 2-minute masala noodles pack.", imageUrl: IMG.rtc, unit: "280 g (4-pack)", pricePaise: 5600, stockQty: 45, keywords: ["noodles", "maggi", "rainy"] },
  { id: "G083", name: "Idli & Dosa Stone-Ground Batter", category: "ready_to_cook", description: "Naturally fermented fresh rice-urad batter.", imageUrl: IMG.dairy, unit: "1 kg", pricePaise: 8800, stockQty: 26, keywords: ["idli", "dosa", "batter"] },
  { id: "G084", name: "Samosa & Spring Roll Pastry Sheets", category: "ready_to_cook", description: "Thin ready-to-fill crispy pastry sheets.", imageUrl: IMG.bakery, unit: "20 sheets", pricePaise: 9900, stockQty: 18, keywords: ["samosa", "pastry", "sheets"] },
  { id: "G085", name: "Tamarind Date Chutney", category: "ready_to_cook", description: "Sweet and tangy dip for samosas, chaat, and snacks.", imageUrl: IMG.tomato, unit: "200 g", pricePaise: 6500, stockQty: 28, keywords: ["chutney", "tamarind", "samosa", "chaat"] },
];

const COUPONS: Array<{
  code: string;
  title: string;
  description: string;
  discountType: CouponDiscountType;
  discountValue: number;
  maxDiscountPaise: number | null;
  minOrderPaise: number;
  applicableScope: CouponScope;
  firstOrderOnly: boolean;
  usageLimitPerUser: number;
}> = [
  {
    code: "GENIE10",
    title: "10% Off Any Order",
    description: "Get 10% off eligible food or grocery orders above ₹199 (up to ₹100 off).",
    discountType: "PERCENT",
    discountValue: 10,
    maxDiscountPaise: 10000,
    minOrderPaise: 19900,
    applicableScope: "ALL",
    firstOrderOnly: false,
    usageLimitPerUser: 10,
  },
  {
    code: "GROCERY50",
    title: "₹50 Off Groceries",
    description: "Flat ₹50 off grocery basket subtotal of ₹399 or more.",
    discountType: "FLAT",
    discountValue: 5000,
    maxDiscountPaise: 5000,
    minOrderPaise: 39900,
    applicableScope: "GROCERY",
    firstOrderOnly: false,
    usageLimitPerUser: 5,
  },
  {
    code: "FIRSTORDER",
    title: "₹75 Off First Demo Order",
    description: "Special welcome discount of ₹75 on your very first grocery/unified order above ₹249.",
    discountType: "FLAT",
    discountValue: 7500,
    maxDiscountPaise: 7500,
    minOrderPaise: 24900,
    applicableScope: "ALL",
    firstOrderOnly: true,
    usageLimitPerUser: 1,
  },
  {
    code: "FRESH15",
    title: "15% Off Fresh Produce & Dairy",
    description: "Save 15% on vegetables, fruits, and dairy items (up to ₹80 off, min ₹149).",
    discountType: "PERCENT",
    discountValue: 15,
    maxDiscountPaise: 8000,
    minOrderPaise: 14900,
    applicableScope: "FRESH_GROCERY",
    firstOrderOnly: false,
    usageLimitPerUser: 5,
  },
  {
    code: "FOODCOMBO",
    title: "₹60 Off Food + Grocery Combo",
    description: "Combine restaurant food AND groceries (total ≥ ₹349) to unlock ₹60 off.",
    discountType: "FLAT",
    discountValue: 6000,
    maxDiscountPaise: 6000,
    minOrderPaise: 34900,
    applicableScope: "FOOD_COMBO",
    firstOrderOnly: false,
    usageLimitPerUser: 5,
  },
  {
    code: "FREEDEL",
    title: "Free Grocery Delivery",
    description: "Waives the ₹25 demo grocery delivery fee on orders above ₹149.",
    discountType: "FREE_DELIVERY",
    discountValue: 0,
    maxDiscountPaise: 2500,
    minOrderPaise: 14900,
    applicableScope: "GROCERY",
    firstOrderOnly: false,
    usageLimitPerUser: 8,
  },
  {
    code: "SPICESAVE25",
    title: "₹25 Off Pantry Restock",
    description: "Flat ₹25 off grocery baskets above ₹250.",
    discountType: "FLAT",
    discountValue: 2500,
    maxDiscountPaise: 2500,
    minOrderPaise: 25000,
    applicableScope: "GROCERY",
    firstOrderOnly: false,
    usageLimitPerUser: 5,
  },
];

async function main() {
  // Fix typo on G056 category safely
  for (const p of PRODUCTS) {
    const category =
      p.id === "G056" ? GroceryCategory.pulses_legumes : p.category;
    await prisma.groceryProduct.upsert({
      where: { id: p.id },
      update: {
        name: p.name,
        category,
        description: p.description,
        imageUrl: p.imageUrl,
        unit: p.unit,
        pricePaise: p.pricePaise,
        originalPricePaise: p.originalPricePaise ?? null,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable ?? p.stockQty > 0,
        isFeatured: p.isFeatured ?? false,
        keywords: p.keywords,
      },
      create: {
        id: p.id,
        name: p.name,
        category,
        description: p.description,
        imageUrl: p.imageUrl,
        unit: p.unit,
        pricePaise: p.pricePaise,
        originalPricePaise: p.originalPricePaise ?? null,
        stockQty: p.stockQty,
        isAvailable: p.isAvailable ?? p.stockQty > 0,
        isFeatured: p.isFeatured ?? false,
        keywords: p.keywords,
      },
    });
  }

  const expiresAt = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000);
  for (const c of COUPONS) {
    await prisma.coupon.upsert({
      where: { code: c.code },
      update: {
        title: c.title,
        description: c.description,
        discountType: c.discountType,
        discountValue: c.discountValue,
        maxDiscountPaise: c.maxDiscountPaise,
        minOrderPaise: c.minOrderPaise,
        applicableScope: c.applicableScope,
        firstOrderOnly: c.firstOrderOnly,
        usageLimitPerUser: c.usageLimitPerUser,
        expiresAt,
        isActive: true,
      },
      create: {
        ...c,
        expiresAt,
        isActive: true,
      },
    });
  }

  const productCount = await prisma.groceryProduct.count();
  const couponCount = await prisma.coupon.count();
  console.log(`Seeded ${productCount} grocery products and ${couponCount} demo coupons.`);
}

main()
  .catch((err) => {
    console.error("Grocery seed failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });

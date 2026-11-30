// Smart Restaurant Ops — تعبئة بيانات تشغيلية تجريبية سريعة (Demo Seed)
import { hybridStore } from './hybridStore'

const DEMO_TABLES = [
  { id: 'tbl_1', name: 'طاولة 01', zone: 'الصالة الرئيسية', seats: 4, activeCheckId: null },
  { id: 'tbl_2', name: 'طاولة 02', zone: 'الصالة الرئيسية', seats: 4, activeCheckId: null },
  { id: 'tbl_3', name: 'طاولة 03', zone: 'التراس', seats: 6, activeCheckId: null },
  { id: 'tbl_4', name: 'طاولة 04', zone: 'الصالة الرئيسية', seats: 2, activeCheckId: null },
]

const DEMO_INGREDIENTS = [
  {
    id: 'ing_ribeye_raw',
    name: 'لحم ريب آي خام',
    unit: 'g',
    currentStock: 12000,
    reorderPoint: 3000,
    costPerUnit: 0.75,
  },
  {
    id: 'ing_dough_ball',
    name: 'عجينة بيتزا / فطير',
    unit: 'g',
    currentStock: 15000,
    reorderPoint: 4000,
    costPerUnit: 0.04,
  },
  {
    id: 'ing_mozzarella',
    name: 'جبنة موتزاريلا',
    unit: 'g',
    currentStock: 8000,
    reorderPoint: 2000,
    costPerUnit: 0.28,
  },
  {
    id: 'ing_boire_base',
    name: 'قاعدة بوا (بصل وكرفس مشوّح)',
    unit: 'g',
    currentStock: 6000,
    reorderPoint: 1500,
    costPerUnit: 0.09,
  },
]

const DEMO_BOM_CARDS = [
  {
    productId: 'prd_ribeye',
    productName: 'ريب آي ستيك (300g)',
    yieldGrams: 300,
    components: [
      { ingredientId: 'ing_ribeye_raw', qty: 300, unit: 'g' },
      { ingredientId: 'ing_boire_base', qty: 40, unit: 'g' },
    ],
  },
  {
    productId: 'prd_pizza',
    productName: 'بيتزا مارغريتا (420g)',
    yieldGrams: 420,
    components: [
      { ingredientId: 'ing_dough_ball', qty: 260, unit: 'g' },
      { ingredientId: 'ing_mozzarella', qty: 160, unit: 'g' },
    ],
  },
]

export async function seedDemoData({ restaurantId = 'rest_main', branchId = 'br_1', actor = null } = {}) {
  const results = { tables: 0, ingredients: 0, bomCards: 0 }

  for (const tbl of DEMO_TABLES) {
    await hybridStore.put({
      restaurantId,
      branchId,
      collection: 'tables',
      recordId: tbl.id,
      payload: { ...tbl, restaurantId, branchId },
      actor,
    })
    results.tables += 1
  }

  for (const ing of DEMO_INGREDIENTS) {
    await hybridStore.put({
      restaurantId,
      branchId,
      collection: 'ingredients',
      recordId: ing.id,
      payload: { ...ing, restaurantId, branchId },
      actor,
    })
    results.ingredients += 1
  }

  for (const card of DEMO_BOM_CARDS) {
    await hybridStore.put({
      restaurantId,
      branchId,
      collection: 'bom_cards',
      recordId: card.productId,
      payload: { ...card, restaurantId, branchId },
      actor,
    })
    results.bomCards += 1
  }

  return results
}

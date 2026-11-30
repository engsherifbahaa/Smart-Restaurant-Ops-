const router = require('express').Router();
const { pool } = require('../db');
const { authenticate } = require('../middleware/auth');
router.use(authenticate);
async function branchAccess(req,res,next){
 try { const b=req.query.branch_id||req.params.branchId;
  if(!b) return res.status(400).json({error:'branch_id required'});
  const r=await pool.query('SELECT 1 FROM user_branch_roles ubr JOIN branches b ON b.id=ubr.branch_id WHERE ubr.user_id=$1 AND ubr.branch_id=$2 AND b.restaurant_id=$3 AND b.is_active=true',[req.auth.userId,b,req.auth.restaurantId]);
  if(!r.rowCount)return res.status(403).json({error:'Branch access denied'}); req.branchId=b;next();
 }catch(e){next(e)}
}
router.get('/',branchAccess,async(req,res,next)=>{try{
 const {order_type='dine_in'}=req.query;if(!['dine_in','takeaway','delivery'].includes(order_type))return res.status(400).json({error:'Invalid order_type'});
 const cats=await pool.query('SELECT id,name,sort_order FROM menu_categories WHERE restaurant_id=$1 ORDER BY sort_order,name',[req.auth.restaurantId]);
 const items=await pool.query(`SELECT mi.id,mi.category_id,mi.name,mi.sku,COALESCE(bp.price,mi.price) price FROM menu_items mi LEFT JOIN menu_item_branch_prices bp ON bp.menu_item_id=mi.id AND bp.branch_id=$2 AND bp.order_type=$3 WHERE mi.restaurant_id=$1 AND mi.is_active=true ORDER BY mi.name`,[req.auth.restaurantId,req.branchId,order_type]);
 res.json({categories:cats.rows,items:items.rows,order_type});
 }catch(e){next(e)}});
router.get('/tables',branchAccess,async(req,res,next)=>{try{const r=await pool.query('SELECT id,table_number,seats,status FROM dining_tables WHERE restaurant_id=$1 AND branch_id=$2 ORDER BY table_number',[req.auth.restaurantId,req.branchId]);res.json({tables:r.rows})}catch(e){next(e)}});
module.exports=router;

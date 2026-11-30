require('dotenv').config();
const bcrypt = require('bcryptjs');
const { pool } = require('../src/db');
(async()=>{
 const {RESTAURANT_NAME,RESTAURANT_SLUG,BRANCH_NAME,BRANCH_CODE,ADMIN_EMAIL,ADMIN_PASSWORD,ADMIN_NAME} = process.env;
 if (![RESTAURANT_NAME,RESTAURANT_SLUG,BRANCH_NAME,BRANCH_CODE,ADMIN_EMAIL,ADMIN_PASSWORD].every(Boolean)) throw new Error('Set restaurant, branch and admin variables in .env before bootstrap.');
 if (ADMIN_PASSWORD.length<12) throw new Error('Bootstrap password must be at least 12 characters.');
 const c=await pool.connect();
 try {
  await c.query('BEGIN');
  const r=await c.query('INSERT INTO restaurants(name,slug) VALUES($1,$2) RETURNING id',[RESTAURANT_NAME,RESTAURANT_SLUG]);
  const restaurantId=r.rows[0].id;
  const b=await c.query('INSERT INTO branches(restaurant_id,name,code) VALUES($1,$2,$3) RETURNING id',[restaurantId,BRANCH_NAME,BRANCH_CODE]);
  const user=await c.query('INSERT INTO app_users(restaurant_id,email,password_hash,full_name) VALUES($1,$2,$3,$4) RETURNING id',[restaurantId,ADMIN_EMAIL,bcrypt.hashSync(ADMIN_PASSWORD,12),ADMIN_NAME||'Administrator']);
  const role=await c.query('INSERT INTO roles(restaurant_id,name,code) VALUES($1,$2,$3) RETURNING id',[restaurantId,'System Administrator','admin']);
  const perm=await c.query("SELECT id FROM permissions WHERE code IN ('orders.create','branches.create')");
  for(const p of perm.rows) await c.query('INSERT INTO role_permissions(role_id,permission_id) VALUES($1,$2)',[role.rows[0].id,p.id]);
  await c.query('INSERT INTO user_branch_roles(restaurant_id,user_id,branch_id,role_id) VALUES($1,$2,$3,$4)',[restaurantId,user.rows[0].id,b.rows[0].id,role.rows[0].id]);
  await c.query('COMMIT'); console.log('Bootstrap completed. Store credentials securely.');
 } catch(e) { await c.query('ROLLBACK'); throw e; }
 finally { c.release(); await pool.end(); }
})().catch(e=>{console.error(e.message);process.exit(1)});

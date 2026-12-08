import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { STOCK_UNITS } from '@/lib/convenience';
export const saveCategory = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(input=>z.object({ id:z.string().uuid().optional(), name:z.string().trim().min(1).max(120) }).parse(input)).handler(async({context,data})=>{
 const res=await context.supabase.rpc('save_product_category',{...(data.id?{_id:data.id}:{}),_name:data.name}); if(res.error)throw Error(res.error.code==='23505'?'Já existe uma categoria com este nome.':res.error.message);return {id:res.data};
});
export const saveStockProduct = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(input=>z.object({ id:z.string().uuid().optional(), name:z.string().trim().min(1).max(120), category:z.string().trim().min(1).max(120), unit:z.enum(STOCK_UNITS), cost:z.number().finite().min(0), price:z.number().finite().min(0), stock:z.number().finite().min(0), minimum:z.number().finite().min(0), barcode:z.string().max(14), directStock:z.boolean(), onMenu:z.boolean() }).parse(input)).handler(async({context,data})=>{
 const {id,...values}=data; const res=await context.supabase.rpc('save_stock_product',{...(id?{_id:id}:{}),_values:values}); if(res.error)throw Error(res.error.message);return {id:res.data};
});
export const recordStockMovement = createServerFn({method:'POST'}).middleware([requireSupabaseAuth]).inputValidator(input=>z.object({ ingredient:z.string().uuid(), kind:z.enum(['compra','ajuste','inventario']), quantity:z.number().finite().min(0), cost:z.number().finite().min(0), reason:z.string().max(80), supplier:z.string().trim().max(200), invoice:z.string().trim().max(120), notes:z.string().trim().max(500) }).parse(input)).handler(async({context,data})=>{
 const res=await context.supabase.rpc('record_inventory_movement',{_ingredient:data.ingredient,_kind:data.kind,_quantity:data.quantity,_cost:data.cost,_reason:data.reason,_supplier:data.supplier,_invoice:data.invoice,_notes:data.notes});if(res.error)throw Error(res.error.message);return {id:res.data};
});

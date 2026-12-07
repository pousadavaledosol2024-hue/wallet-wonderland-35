import { useState } from 'react';
import { useQueryClient,useSuspenseQuery } from '@tanstack/react-query';
import { useServerFn } from '@tanstack/react-start';
import { Plus,Pencil,Tags } from 'lucide-react';
import { toast } from 'sonner';
import { operationsOptions } from '@/lib/operations';
import { catalogCategories } from '@/lib/convenience';
import { saveCategory } from '@/lib/convenience.functions';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select,SelectContent,SelectItem,SelectTrigger,SelectValue } from '@/components/ui/select';
import { Dialog,DialogContent,DialogHeader,DialogTitle } from '@/components/ui/dialog';
export function CategoryPicker({value,onChange,id='product-category'}:{value:string;onChange:(v:string)=>void;id?:string}){
 const {data}=useSuspenseQuery(operationsOptions);
 return <div className="space-y-2 min-w-0"><Label htmlFor={id}>Categoria</Label><Select value={value} onValueChange={onChange}><SelectTrigger id={id} className="w-full"><SelectValue /></SelectTrigger><SelectContent>{catalogCategories(data.categories.map(c=>c.name),[...data.products.map(p=>p.category),value]).map(c=><SelectItem key={c} value={c} className="whitespace-normal">{c}</SelectItem>)}</SelectContent></Select><CategoryManager onCreated={onChange} compact /></div>;
}
export function CategoryManager({onCreated,compact=false}:{onCreated?:(v:string)=>void;compact?:boolean}){
 const {data}=useSuspenseQuery(operationsOptions),qc=useQueryClient(),save=useServerFn(saveCategory);
 const [open,setOpen]=useState(false),[name,setName]=useState(''),[id,setId]=useState<string|undefined>(),[busy,setBusy]=useState(false);
 const persist=async()=>{if(busy||!name.trim())return;setBusy(true);try{await save({data:{...(id?{id}:{}),name}});await qc.invalidateQueries({queryKey:operationsOptions.queryKey});onCreated?.(name.trim());toast.success(id?'Categoria renomeada; produtos atualizados.':'Categoria criada');setName('');setId(undefined);if(compact)setOpen(false);}catch(e){toast.error(e instanceof Error?e.message:'Não foi possível salvar a categoria.');}finally{setBusy(false);}};
 return <><Button size="sm" type="button" variant="outline" disabled={!data.isAdmin} onClick={()=>{setOpen(true);setName('');setId(undefined);}}>{compact?<Plus className="h-4 w-4"/>:<Tags className="h-4 w-4"/>}{compact?'Nova Categoria':'Gerenciar categorias'}</Button><Dialog open={open} onOpenChange={o=>!busy&&setOpen(o)}><DialogContent className="max-h-[85vh] overflow-y-auto"><DialogHeader><DialogTitle>{id?'Renomear categoria':'Nova categoria'}</DialogTitle></DialogHeader><Label htmlFor="category-name">Nome da categoria</Label><Input id="category-name" maxLength={120} value={name} onChange={e=>setName(e.target.value)}/><Button disabled={busy||!name.trim()} onClick={()=>void persist()}>{busy?'Salvando…':id?'Salvar nome':'Criar categoria'}</Button>{!compact&&<ul className="divide-y">{catalogCategories(data.categories.map(c=>c.name),data.products.map(p=>p.category)).map(c=>{const row=data.categories.find(r=>r.name===c);return <li key={c} className="flex items-center justify-between gap-2 py-2 text-sm"><span className="min-w-0 break-words">{c}</span><Button variant="ghost" size="icon" aria-label={`Renomear ${c}`} onClick={()=>{setId(row?.id);setName(c);}}><Pencil className="h-4 w-4"/></Button></li>;})}</ul>}</DialogContent></Dialog></>;
}

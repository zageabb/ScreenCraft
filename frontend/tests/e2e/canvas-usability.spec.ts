import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

const layout=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
const app={
 application_id:'canvas-test',name:'Canvas test',start_screen:'home',default_theme:'light',screen_order:['home'],
 screens:[{id:'home',name:'Home',viewport:{width:1600,height:1200},layout:{mode:'freeform',overflow_x:'auto',overflow_y:'auto'},nodes:[
  {id:'title',type:'text',parent_id:null,props:{text:'Workspace title'},layout:layout(32,32,200,40)},
  {id:'description',type:'x-textarea',parent_id:null,props:{placeholder:'Specification'},layout:layout(32,120,320,160)},
  {id:'dialog',type:'modal',parent_id:null,props:{label:'Trace dialog'},layout:layout(400,40,300,240)},
  {id:'launch',type:'button',parent_id:null,props:{label:'Open trace'},action:{type:'show_modal',target_node:'dialog'},layout:layout(32,320,160,40)}
 ]}],components:[],themes:{light:{tokens:{'surface.default':'#fff','text.primary':'#172033'}}},datasets:[],assets:[]
};

test('zoom changes display scale, movement remains in document coordinates and save excludes zoom',async({page})=>{
 await openEditor(page);
 for(let i=0;i<5;i++)await page.getByRole('button',{name:'Zoom out',exact:true}).click();
 await expect(page.getByLabel('Canvas zoom')).toHaveText('50%');
 const title=page.locator('.canvas-node[data-object-type="text"]');
 const bounds=await title.boundingBox();
 if(!bounds)throw Error('Missing title bounds');
 expect(Math.round(bounds.width)).toBe(100);
 await page.mouse.move(bounds.x+20,bounds.y+10);
 await page.mouse.down();
 await page.mouse.move(bounds.x+60,bounds.y+30,{steps:5});
 await page.mouse.up();
 const saved=page.waitForRequest(r=>r.url().endsWith('/api/projects/p1')&&r.method()==='PUT');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 const doc=(await saved).postDataJSON().document;
 const node=doc.screens[0].nodes.find((n:any)=>n.id==='title');
 expect(node.layout.x).toBe(112);
 expect(node.layout.y).toBe(72);
 expect(node.layout.width).toBe(200);
 expect(doc.screens[0].viewport).toEqual({width:1600,height:1200});
 expect(doc.zoom).toBeUndefined();
 await page.getByRole('button',{name:'Fit canvas'}).click();
 await expect(page.getByLabel('Canvas zoom')).not.toHaveText('100%');
 await page.getByRole('button',{name:'Reset zoom'}).click();
 await expect(page.getByLabel('Canvas zoom')).toHaveText('100%');
});

test('dialogs are hidden in design, editable through layers, and open through preview actions',async({page})=>{
 await openEditor(page);
 const canvas=page.locator('.canvas');
 await expect(canvas.getByText('Trace dialog')).toHaveCount(0);
 await page.getByLabel('Show dialogs').check();
 await expect(canvas.getByText('Trace dialog')).toBeVisible();
 await page.getByLabel('Show dialogs').uncheck();
 await expect(canvas.getByText('Trace dialog')).toHaveCount(0);
 await page.getByRole('button',{name:'modal · dialog',exact:true}).click();
 await expect(canvas.getByText('Trace dialog')).toBeVisible();
 await page.getByRole('button',{name:'▶ Preview'}).click();
 await expect(canvas.getByText('Trace dialog')).toHaveCount(0);
 await canvas.getByRole('button',{name:'Open trace'}).click();
 await expect(canvas.getByText('Trace dialog')).toBeVisible();
 await canvas.getByRole('button',{name:'Close',exact:true}).click();
 await expect(canvas.getByText('Trace dialog')).toHaveCount(0);
});

test('textarea fills authored dimensions in editor and actual offline HTML',async({page})=>{
 await openEditor(page);
 const control=page.locator('.canvas textarea[placeholder="Specification"]');
 const box=await control.boundingBox();
 expect(Math.round(box!.width)).toBe(320);
 expect(Math.round(box!.height)).toBe(160);
 const html=execFileSync('python3',['-c','import json,sys; from screencraft.export import interactive_html; print(interactive_html(json.load(sys.stdin)))'],{
 input:JSON.stringify(app),encoding:'utf8',env:{...process.env,PYTHONPATH:resolve(process.cwd(),'../backend')}
 });
 await page.setContent(html,{waitUntil:'load'});
 const exported=page.locator('textarea[data-node-id="description"]');
 await expect(exported).toBeVisible();
 const exportedBox=await exported.boundingBox();
 expect(Math.round(exportedBox!.width)).toBe(320);
 expect(Math.round(exportedBox!.height)).toBe(160);
 await expect(exported).toHaveCSS('margin','0px');
 await expect(exported).toHaveCSS('resize','none');
});

async function openEditor(page:import('@playwright/test').Page){
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  let json:any={error:'Not mocked'},status=200;
  if(path==='/api/auth-mode')json={mode:'local'};
  else if(path==='/api/me')json={username:'tester',id:'u1',is_admin:true};
  else if(path==='/api/projects')json={projects:[{id:'p1',name:'Canvas test',revision:1,role:'owner'}]};
  else if(path==='/api/projects/p1'&&method==='GET')json={id:'p1',revision:1,role:'owner',document:app};
  else if(path==='/api/projects/p1'&&method==='PUT')json={revision:2};
  else status=404;
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(json)});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Open',exact:true}).click();
 await expect(page.locator('.canvas')).toBeVisible();
}

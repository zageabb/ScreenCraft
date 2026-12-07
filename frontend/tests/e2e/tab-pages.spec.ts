import {test,expect} from '@playwright/test';
import {execFileSync} from 'node:child_process';
import {resolve} from 'node:path';

const layout=(x:number,y:number,width:number,height:number)=>({x,y,width,height});
const app={
 application_id:'tabs-test',name:'Tabs test',start_screen:'home',default_theme:'light',screen_order:['home'],
 screens:[{id:'home',name:'Home',viewport:{width:1280,height:800},layout:{mode:'freeform'},nodes:[
  {id:'shared',type:'text',parent_id:null,props:{text:'Shared header'},layout:layout(20,10,200,30)},
  {id:'results',type:'tabs',parent_id:null,props:{pages:[{id:'a',label:'Internal'},{id:'b',label:'Market'},{id:'c',label:'Disabled',enabled:false},{id:'d',label:'Hidden',visible:false}],default_tab:'a',position:'top'},layout:layout(20,65,440,300)},
  {id:'estimate',type:'input',parent_id:'results',tab_id:'a',props:{placeholder:'Estimate'},layout:layout(15,25,160,40)},
  {id:'evidence',type:'text',parent_id:'results',tab_id:'b',props:{text:'Market evidence'},layout:layout(15,25,200,40)}
 ]}],components:[],themes:{light:{tokens:{'surface.default':'#ffffff','text.primary':'#172033'}}},datasets:[],assets:[]
};

test('offline tabs select local contents and preserve input state without network access',async({page})=>{
 const html=execFileSync('python3',['-c','import json,sys; from screencraft.export import interactive_html; print(interactive_html(json.load(sys.stdin)))'],{
  input:JSON.stringify(app),encoding:'utf8',env:{...process.env,PYTHONPATH:resolve(process.cwd(),'../backend')}
 });
 const requests:string[]=[];page.on('request',r=>requests.push(r.url()));
 await page.setContent(html,{waitUntil:'load'});
 const tabs=page.getByRole('tablist',{name:'Tabs'});
 await expect(tabs.getByRole('tab',{name:'Internal'})).toHaveAttribute('aria-selected','true');
 await expect(tabs.getByRole('tab',{name:'Disabled'})).toBeDisabled();
 await expect(tabs.getByRole('tab',{name:'Hidden'})).toHaveCount(0);
 await page.getByPlaceholder('Estimate').fill('125');
 await tabs.getByRole('tab',{name:'Market'}).click();
 await expect(page.getByText('Market evidence')).toBeVisible();
 await expect(page.getByPlaceholder('Estimate')).toHaveCount(0);
 await expect(page.getByText('Shared header')).toBeVisible();
 await tabs.getByRole('tab',{name:'Market'}).press('ArrowLeft');
 await expect(page.getByPlaceholder('Estimate')).toHaveValue('125');
 await expect(page.getByRole('heading',{name:'Home',exact:true})).toBeVisible();
 expect(requests).toEqual([]);
});

test('editor reorder and duplication preserve stable page membership in saved document',async({page})=>{
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  let json:any={error:'Not mocked'},status=200;
  if(path==='/api/auth-mode')json={mode:'local'};
  else if(path==='/api/me')json={username:'tester',id:'u1',is_admin:true};
  else if(path==='/api/projects')json={projects:[{id:'p1',name:'Tabs test',revision:1,role:'owner'}]};
  else if(path==='/api/projects/p1'&&method==='GET')json={id:'p1',revision:1,role:'owner',document:app};
  else if(path==='/api/projects/p1'&&method==='PUT')json={revision:2};
  else status=404;
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(json)});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Open',exact:true}).click();
 await page.getByRole('tab',{name:'Market'}).click();
 await expect(page.locator('.canvas')).toContainText('Market evidence');
 await expect(page.locator('.canvas').getByPlaceholder('Estimate')).toHaveCount(0);
 await page.getByRole('button',{name:'Move up',exact:true}).nth(1).click();
 await page.getByRole('button',{name:'Duplicate tab',exact:true}).first().click();
 const saved=page.waitForRequest(r=>r.url().endsWith('/api/projects/p1')&&r.method()==='PUT');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 const doc=(await saved).postDataJSON().document;
 const nodes=doc.screens[0].nodes;
 const pages=nodes.find((n:any)=>n.id==='results').props.pages;
 expect(pages[0].id).toBe('b');
 expect(pages[1].label).toBe('Market copy');
 expect(nodes.find((n:any)=>n.id==='evidence').tab_id).toBe('b');
 const copied=nodes.find((n:any)=>n.tab_id===pages[1].id);
 expect(copied.props.text).toBe('Market evidence');
 expect(copied.id).not.toBe('evidence');
 expect(doc.screen_order).toEqual(['home']);
});

test('deleting a tab removes descendants and reconciles external references',async({page})=>{
 const fixture=structuredClone(app) as any;
 fixture.datasets=[{id:'records',columns:[{id:'Name',type:'text'}],rows:[],persistence:'seed-reset'}];
 fixture.screens[0].nodes.push(
  {id:'tab-table',type:'table',parent_id:'results',tab_id:'a',props:{dataset_id:'records'},layout:layout(15,80,250,100)},
  {id:'search',type:'x-search',parent_id:null,props:{target_table_id:'tab-table'},layout:layout(500,20,200,40)},
  {id:'pagination',type:'x-pagination',parent_id:null,props:{target_table_id:'tab-table'},layout:layout(500,70,200,40)},
  {id:'detail',type:'x-record-detail',parent_id:null,props:{source_table_id:'tab-table',dataset_id:'records'},layout:layout(500,120,200,150)},
  {id:'submit',type:'button',parent_id:null,props:{label:'Submit'},action:{type:'add_mock_row',dataset_id:'records',field_bindings:{Name:'estimate'}},layout:layout(500,300,200,40)}
 );
 await page.route('**/api/**',async route=>{
  const path=new URL(route.request().url()).pathname,method=route.request().method();
  let json:any={error:'Not mocked'},status=200;
  if(path==='/api/auth-mode')json={mode:'local'};
  else if(path==='/api/me')json={username:'tester',id:'u1',is_admin:true};
  else if(path==='/api/projects')json={projects:[{id:'p1',name:'Tabs test',revision:1,role:'owner'}]};
  else if(path==='/api/projects/p1'&&method==='GET')json={id:'p1',revision:1,role:'owner',document:fixture};
  else if(path==='/api/projects/p1'&&method==='PUT')json={revision:2};
  else status=404;
  await route.fulfill({status,contentType:'application/json',body:JSON.stringify(json)});
 });
 await page.goto('/');
 await page.getByRole('button',{name:'Open',exact:true}).click();
 await page.getByRole('tab',{name:'Internal'}).click();
 page.once('dialog',dialog=>dialog.accept());
 await page.getByRole('button',{name:'Delete tab',exact:true}).first().click();
 const saved=page.waitForRequest(r=>r.url().endsWith('/api/projects/p1')&&r.method()==='PUT');
 await page.getByRole('button',{name:'Save',exact:true}).click();
 const nodes=(await saved).postDataJSON().document.screens[0].nodes;
 const node=(id:string)=>nodes.find((n:any)=>n.id===id);
 expect(node('estimate')).toBeUndefined();
 expect(node('tab-table')).toBeUndefined();
 expect(node('search').props.target_table_id).toBeUndefined();
 expect(node('pagination').props.target_table_id).toBeUndefined();
 expect(node('detail').props.source_table_id).toBeUndefined();
 expect(node('submit').action).toBeUndefined();
 expect(node('results').props.default_tab).toBe('b');
 expect(node('evidence').tab_id).toBe('b');
});

export type Action={type:string;target_screen?:string;target_node?:string;dataset_id?:string;text?:string;values?:Record<string,unknown>;field_bindings?:Record<string,string>}
export type Node={id:string;type:string;parent_id:string|null;tab_id?:string;props:Record<string,any>;layout:Record<string,any>;style?:Record<string,string>;action?:Action;bindings?:Record<string,any>;responsive?:any[];accessibility?:Record<string,any>}
export type Screen={id:string;name:string;viewport:{width:number;height:number};layout:Record<string,any>;nodes:Node[];shared_navigation_hidden?:boolean}
export type Dataset={id:string;columns:{id:string;type:string}[];rows:Record<string,any>[];persistence?:string}
export type SharedNavItem={id:string;label:string;target_screen?:string;parent_id?:string|null;icon?:string;hidden_on?:string[]};
export type SharedNavigation={enabled:boolean;position:'left'|'right'|'top';collapsible:boolean;initial_collapsed?:boolean;mobile_collapsed?:boolean;items:SharedNavItem[]};
export type Document={application_palette?:{preset:'screencraft'|'corporate'|'custom'};shared_navigation?:SharedNavigation;application_id:string;name:string;start_screen:string;default_theme:string;screen_order:string[];screens:Screen[];components:any[];themes:Record<string,{tokens:Record<string,string>}>;datasets:Dataset[];assets:any[]}
import {palettePresets} from './palettePresets';
import catalogue from './catalogue.snapshot.json';
export const palette=catalogue.objects.map(o=>o.id);
export const catalogueEntries=catalogue.objects;
export const catalogueInfo={source:catalogue.canonical_source,sha:catalogue.source_blob_sha,version:catalogue.catalogue_version};
export function isContainer(type:string){return type!=='table'&&isSupported(type)&&!!catalogueEntries.find(o=>o.id===type)?.container?.supports_children}
export function isSupported(type:string){return new Set(['text','button','input','select','checkbox','table','image','container','tabs','modal','x-card','x-grid','x-flex','x-toolbar','x-date','x-number','x-textarea','x-kpi','x-chart','x-editable-grid','x-spreadsheet','x-record-detail','x-time','x-radio','x-toggle','x-file-upload','x-search','x-tree','x-list','x-pagination','x-menu','x-breadcrumbs','x-schema-map','x-timeline','x-file-preview','x-diagram','x-accordion','x-wizard','x-sidebar','x-splitter']).has(type)}
export function descendants(screen:Screen,nodeId:string){const result=new Set<string>();let frontier=[nodeId];while(frontier.length){const id=frontier.pop()!;for(const n of screen.nodes){if(n.parent_id===id&&!result.has(n.id)){result.add(n.id);frontier.push(n.id)}}}return result}
export function removeNodeTree(doc:Document,screenId:string,nodeId:string){const screen=doc.screens.find(s=>s.id===screenId);if(!screen)return doc;const removed=descendants(screen,nodeId);removed.add(nodeId);return {...doc,screens:doc.screens.map(s=>s.id!==screenId?s:{...s,nodes:s.nodes.filter(n=>!removed.has(n.id)).map(n=>reconcileDeletedReferences(n,removed))})}}
export function reparentNode(doc:Document,screenId:string,nodeId:string,parentId:string|null){const s=doc.screens.find(s=>s.id===screenId);if(!s)return doc;const node=s.nodes.find(n=>n.id===nodeId);if(!node||parentId===nodeId)return doc;if(parentId){const parent=s.nodes.find(n=>n.id===parentId);if(!parent||!isContainer(parent.type)||descendants(s,nodeId).has(parentId))return doc}return updateNode(doc,screenId,nodeId,n=>assignTabParent({...n,layout:{...n.layout,x:24,y:24}},s.nodes.find(p=>p.id===parentId),parentId))}
export function reorderScreen(doc:Document,screenId:string,direction:-1|1){const order=[...doc.screen_order];const i=order.indexOf(screenId);const j=i+direction;if(i<0||j<0||j>=order.length)return doc;[order[i],order[j]]=[order[j],order[i]];return {...doc,screen_order:order}}
/** Remove a screen without orphaning navigation actions or the document entry screen. */
export function removeScreen(doc:Document,screenId:string):Document {
 if(doc.screens.length<=1||!doc.screens.some(s=>s.id===screenId))return doc;
 const screens=doc.screens.filter(s=>s.id!==screenId).map(s=>({...s,nodes:s.nodes.map(n=>
   n.action?.type==='navigate'&&n.action.target_screen===screenId
     ?{...n,action:undefined}:n
 )}));
 const order=doc.screen_order.filter(id=>id!==screenId);
 const shared_navigation=doc.shared_navigation?(()=>{const items=doc.shared_navigation!.items.filter(item=>item.target_screen!==screenId);const ids=new Set(items.map(item=>item.id));return {...doc.shared_navigation!,items:items.map(item=>({...item,parent_id:item.parent_id&&ids.has(item.parent_id)?item.parent_id:null,hidden_on:item.hidden_on?.filter(s=>s!==screenId)}))}})():undefined;
 return {...doc,screens,screen_order:order,...(shared_navigation?{shared_navigation}:{}),
   start_screen:doc.start_screen===screenId?(order[0]||screens[0].id):doc.start_screen};
}
export function cloneSubtree(screen:Screen,nodeId:string){const ids=descendants(screen,nodeId);ids.add(nodeId);const idMap=new Map([...ids].map(id=>[id,crypto.randomUUID()]));return screen.nodes.filter(n=>ids.has(n.id)).map(n=>({...cloneDoc(n),id:idMap.get(n.id)!,parent_id:n.id===nodeId?null:(n.parent_id?idMap.get(n.parent_id)||null:null),tab_id:n.id===nodeId?undefined:n.tab_id,action:n.action?.target_node&&idMap.has(n.action.target_node)?{...n.action,target_node:idMap.get(n.action.target_node)}:n.action}))}

export const COLLAPSIBLE_TYPES=new Set(['container','x-card','x-grid','x-flex','x-toolbar','x-sidebar','x-splitter']);
export function defaultSharedNavigation(doc:Document):SharedNavigation{return {enabled:true,position:'left',collapsible:true,initial_collapsed:false,mobile_collapsed:true,items:doc.screen_order.map(id=>({id:'nav-'+crypto.randomUUID().slice(0,8),label:doc.screens.find(s=>s.id===id)?.name||id,target_screen:id}))}}
export function newNode(type:string,x=24,y=24):Node{
 const props:Record<string,any>=type==='button'?{label:'Button'}:type==='text'?{text:'Text'}:type==='select'?{options:['Option 1','Option 2']}:(type==='table'||type==='x-editable-grid')?{dataset_id:'',searchable:true,sortable:true,selectable:type==='x-editable-grid',page_size:0}:type==='x-spreadsheet'?{label:'Spreadsheet',engine:'univer',workbook_ref:'',mode:'read-only',show_formula_bar:true,show_sheet_tabs:true,show_ribbon:false,allow_xlsx_import:false,allow_xlsx_export:false}:type==='x-schema-map'?{label:'Schema map',tables:[{id:'source',label:'Source',fields:['ID','Name'],x:25,y:45},{id:'target',label:'Target',fields:['ID','Source ID'],x:270,y:45}],links:[{source:'source',target:'target'}]}:type==='x-diagram'?{label:'Diagram',nodes:[{id:'source',label:'Start',x:25,y:45},{id:'target',label:'Finish',x:270,y:45}],links:[{source:'source',target:'target'}]}:type==='x-timeline'?{label:'Timeline',dataset_id:'',date_column:'Date',title_column:''}:type==='x-file-preview'?{label:'File preview',accept:'.txt,.md,.json,.csv,.pdf,image/*'}:type==='x-menu'?{label:'Menu',use_shared:true,items:[]}:type==='x-breadcrumbs'?{label:'Breadcrumbs'}:type==='x-tree'?{label:'Tree',dataset_id:'',label_column:'',id_column:'',parent_column:'parent_id'}:type==='x-list'?{label:'List',dataset_id:'',label_column:''}:type==='x-pagination'?{label:'Pages',target_table_id:''}:type==='x-time'?{label:'Time',required:false}:type==='x-radio'?{label:'Choose',options:['Option 1','Option 2'],required:false}:type==='x-toggle'?{label:'Enabled',required:false}:type==='x-file-upload'?{label:'Choose file',accept:'',required:false}:type==='x-search'?{label:'Search',placeholder:'Search records'}:type==='x-record-detail'?{label:'Record details',dataset_id:'',editable:false,source_table_id:''}:type==='x-kpi'?{label:'Total',value:'100',aggregation:'count'}:type==='x-chart'?{label:'Chart',chart_type:'bar',aggregation:'count'}:type==='tabs'||type==='x-wizard'?{label:type==='tabs'?'Tabs':'Wizard',tab_labels:type==='tabs'?['Tab 1','Tab 2']:['Step 1','Step 2']}:type==='x-accordion'?{label:'Details',expanded:true}:type==='x-sidebar'?{label:'Sidebar',sidebar_width:180}:type==='x-splitter'?{label:'Splitter',split_percent:50}:type==='x-toolbar'?{label:'Toolbar'}:type==='x-card'?{label:'Card'}:type==='x-grid'?{label:'Grid'}:type==='x-date'?{label:'Date'}:type==='x-number'?{placeholder:'0'}:type==='x-textarea'?{placeholder:'Enter text'}:{};
 const container=isContainer(type);
 return {id:crypto.randomUUID(),type,parent_id:null,props,layout:{x,y,width:(type==='table'||type==='x-editable-grid'||type==='x-spreadsheet'||type==='x-chart'||type==='x-record-detail'||type==='x-tree'||type==='x-list'||['x-schema-map','x-timeline','x-file-preview','x-diagram'].includes(type))?480:container?420:200,height:(type==='x-spreadsheet'?340:(type==='table'||type==='x-editable-grid'||type==='x-spreadsheet'||type==='x-chart'||type==='x-record-detail'||type==='x-tree'||type==='x-list'||['x-schema-map','x-timeline','x-file-preview','x-diagram'].includes(type))?240:container?220:type==='x-kpi'?90:44),overflow_x:'auto',overflow_y:'auto',...(type==='x-grid'?{mode:'grid'}:['x-flex','x-toolbar','x-sidebar','x-splitter'].includes(type)?{mode:'flex'}:{})}};
}
export function updateNode(doc:Document,screenId:string,nodeId:string,update:(n:Node)=>Node):Document{return {...doc,screens:doc.screens.map(s=>s.id!==screenId?s:{...s,nodes:s.nodes.map(n=>n.id!==nodeId?n:update(n))})}}
export function insertNode(doc:Document,screenId:string,node:Node):Document{return {...doc,screens:doc.screens.map(s=>s.id!==screenId?s:{...s,nodes:[...s.nodes,node]})}}
export function cloneDoc<T>(doc:T):T{return JSON.parse(JSON.stringify(doc))}
export const blank:Document={application_palette:{preset:'screencraft'},application_id:'local',name:'Untitled Application',start_screen:'home',default_theme:'light',screen_order:['home'],screens:[{id:'home',name:'Home',viewport:{width:1280,height:800},layout:{mode:'freeform',overflow_x:'auto',overflow_y:'auto'},nodes:[]}],components:[],themes:{light:{tokens:{...palettePresets.screencraft.light}},dark:{tokens:{...palettePresets.screencraft.dark}}},datasets:[],assets:[]};

export type TabPage={id:string;label:string;enabled?:boolean;visible?:boolean;icon?:string};
export function explicitPages(node?:Node):TabPage[]|undefined{return node?.type==='tabs'&&Array.isArray(node.props.pages)?node.props.pages:undefined}
export function assignTabParent(node:Node,parent?:Node,parentId:string|null=null,tabId?:string):Node{
 const pages=explicitPages(parent);const props={...node.props};
 if(pages)delete props.tab_index;
 return {...node,props,parent_id:parentId,tab_id:pages?(pages.some(p=>p.id===tabId)?tabId:node.parent_id===parentId&&pages.some(p=>p.id===node.tab_id)?node.tab_id:parent!.props.default_tab):undefined};
}
export function upgradeTabs(doc:Document,screenId:string,nodeId:string):Document{
 return {...doc,screens:doc.screens.map(s=>{
 if(s.id!==screenId)return s;const node=s.nodes.find(n=>n.id===nodeId);
 if(!node||node.type!=='tabs'||explicitPages(node))return s;
 const labels=Array.isArray(node.props.tab_labels)&&node.props.tab_labels.length?node.props.tab_labels:['Step 1','Step 2'];
 const pages:TabPage[]=labels.map((label:string)=>({id:crypto.randomUUID(),label}));
 const props:Record<string,any>={...node.props,pages,default_tab:pages[0].id};delete props.tab_labels;
 return {...s,nodes:s.nodes.map(n=>n.id===nodeId?{...n,props}:n.parent_id===nodeId?assignTabParent(n,{...node,props},nodeId,pages[Number(n.props.tab_index)||0]?.id||pages[0].id):n)};
 })};
}
export function deleteTabPage(doc:Document,screenId:string,nodeId:string,pageId:string):Document{
 const s=doc.screens.find(s=>s.id===screenId),node=s?.nodes.find(n=>n.id===nodeId),pages=explicitPages(node);
 if(!s||!node||!pages)return doc;
 const remaining=pages.filter(p=>p.id!==pageId),available=remaining.filter(p=>p.enabled!==false&&p.visible!==false);
 if(!available.length)return doc;
 let next=doc;for(const child of s.nodes.filter(n=>n.parent_id===nodeId&&n.tab_id===pageId))next=removeNodeTree(next,screenId,child.id);
 return updateNode(next,screenId,nodeId,n=>({...n,props:{...n.props,pages:remaining,default_tab:available.some(p=>p.id===n.props.default_tab)?n.props.default_tab:available[0].id}}));
}

/** Copy a complete page as one transaction, preserving nested page ownership. */
export function duplicateTabPage(doc:Document,screenId:string,nodeId:string,pageId:string):Document{
 const screen=doc.screens.find(s=>s.id===screenId),node=screen?.nodes.find(n=>n.id===nodeId),pages=explicitPages(node);
 const source=pages?.find(p=>p.id===pageId);
 if(!screen||!node||!pages||!source||pages.length>=100)return doc;
 const roots=screen.nodes.filter(n=>n.parent_id===nodeId&&n.tab_id===pageId);
 const ids=new Set<string>();
 for(const root of roots){ids.add(root.id);for(const id of descendants(screen,root.id))ids.add(id)}
 if(screen.nodes.length+ids.size>500)return doc;
 const page={...source,id:crypto.randomUUID(),label:source.label+' copy'};
 const map=new Map([...ids].map(id=>[id,crypto.randomUUID()]));
 const copies=screen.nodes.filter(n=>ids.has(n.id)).map(n=>{
  const copy=cloneDoc(n);
  copy.id=map.get(n.id)!;
  if(n.parent_id===nodeId)copy.tab_id=page.id;
  else if(n.parent_id&&map.has(n.parent_id))copy.parent_id=map.get(n.parent_id)!;
  if(copy.action?.target_node&&map.has(copy.action.target_node))copy.action.target_node=map.get(copy.action.target_node);
  if(copy.action?.field_bindings)copy.action.field_bindings=Object.fromEntries(Object.entries(copy.action.field_bindings).map(([field,id])=>[field,map.get(id)||id]));
  for(const key of ['source_table_id','target_table_id'])if(typeof copy.props[key]==='string'&&map.has(copy.props[key]))copy.props[key]=map.get(copy.props[key]);
  return copy;
 });
 const nextPages=[...pages];nextPages.splice(pages.indexOf(source)+1,0,page);
 return {...doc,screens:doc.screens.map(s=>s.id!==screenId?s:{...s,nodes:[...s.nodes.map(n=>n.id===nodeId?{...n,props:{...n.props,pages:nextPages}}:n),...copies]})};
}

/** Clear known node references after deleting a subtree, never silently retarget them. */
export function reconcileDeletedReferences(node:Node,removed:Set<string>):Node{
 const props={...node.props};let action=node.action;
 for(const key of ['source_table_id','target_table_id']){
  if(typeof props[key]==='string'&&removed.has(props[key]))delete props[key];
 }
 if(action?.target_node&&removed.has(action.target_node))action=undefined;
 if(action?.field_bindings&&Object.values(action.field_bindings).some(id=>removed.has(id))){
  // Disable the action rather than inserting an incomplete record after a bound input disappears.
  action=undefined;
 }
 return {...node,props,action};
}

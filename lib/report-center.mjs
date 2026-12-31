import {CATEGORIES,buildReport,dateLabel,monthLabel,GROUP_LABELS} from './report-model.mjs';
import {renderReport,downloadReport} from './report-export.mjs';

export const reportCenterCSS=`
.kfr{font:15px/1.5 system-ui,-apple-system,sans-serif;color:#20382f;background:#f3f7f5;padding:24px;box-sizing:border-box;border-radius:20px;max-width:1600px;margin:auto}.kfr *{box-sizing:border-box}.kfr h1,.kfr h2,.kfr p{margin:0}.kfr h1{font-size:clamp(23px,3vw,34px);font-weight:750;letter-spacing:-1px}.kfr h2{font-size:19px}.kfr .sub{color:#60766b;font-size:14px}.kfr .eyebrow{color:#17674e;font-size:12px;font-weight:750;letter-spacing:1px}.kfr .top{display:flex;justify-content:space-between;gap:16px;align-items:center;margin-bottom:21px}.kfr .panel{border:1px solid #dce8e0;border-radius:14px;background:white;padding:20px;margin:0 0 16px;box-shadow:0 2px 8px #18382a08}.kfr .controls{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-top:16px}.kfr label{display:block;font-weight:650;font-size:13px}.kfr select,.kfr input{width:100%;min-height:42px;margin:5px 0 0;border:1px solid #cadbd1;background:#fff;border-radius:8px;padding:9px 10px;color:#20382f;font:inherit}.kfr .presets{display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:8px;margin-top:15px}.kfr .preset{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:5px;padding:9px;background:#f4f8f5;border:1px solid #e1ebe3;border-radius:9px}.kfr .preset strong{font-size:12px;flex:1;min-width:76px}.kfr .preset button{font-size:12px;padding:6px 9px}.kfr .preset button[aria-pressed=true]{background:#17674e;color:#fff;border-color:#17674e}.kfr button{font:inherit;font-weight:650;border:1px solid #c6dbcf;background:#fff;color:#17674e;padding:10px 14px;border-radius:8px;cursor:pointer}.kfr button:hover{background:#e8f4ed}.kfr button:focus-visible,.kfr select:focus-visible,.kfr input:focus-visible{outline:3px solid #57a68c;outline-offset:2px}.kfr .downloads button{background:#17674e;color:#fff;border-color:#17674e}.kfr button:disabled{opacity:.43;cursor:not-allowed}.kfr .downloads{display:flex;flex-wrap:wrap;gap:8px}.kfr .summary{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin-bottom:12px}.kfr .metric{padding:10px 16px;border-radius:10px;background:#edf6f0;color:#17674e;font-weight:750;font-size:22px;font-variant-numeric:tabular-nums}.kfr .metric small{font-size:11px;display:block;color:#557465;font-weight:650}.kfr .preview{overflow:auto;border:1px solid #dce8e0;border-radius:8px;background:#fff}.kfr canvas{display:block;width:100%;height:auto;min-width:700px}.kfr .warn{margin:12px 0;padding:10px 14px;background:#fff7dd;border-left:3px solid #ba8119;color:#715015;font-size:13px}.kfr .demo{padding:7px 12px;border-radius:24px;background:#fff0c8;color:#674a09;font-size:12px;font-weight:750}.kfr .sr-only{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)}.kfr .status{margin-top:8px;color:#536b60;font-size:13px}.kfr [hidden]{display:none!important}@media(max-width:640px){.kfr{padding:13px}.kfr .panel{padding:15px}.kfr .top{align-items:flex-start;flex-direction:column}.kfr .controls{grid-template-columns:1fr 1fr}.kfr .downloads{width:100%}.kfr .downloads button{flex:1}}
`;
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text)n.textContent=text;if(cls)n.className=cls;return n;};
const add=(p,...nodes)=>{p.append(...nodes);return p};
const makeOption=(value,text)=>{const o=el('option',text);o.value=value;return o;};
const addMonths=(month,n)=>{const [y,m]=month.split('-').map(Number),d=new Date(Date.UTC(y,m-1+n,1));return d.toISOString().slice(0,7);};
export function mountReportCenter(root,data){
  if(!root)throw Error('Report Center needs a mount element.');
  root.replaceChildren();
  const app=el('section',null,'kfr'),style=el('style',reportCenterCSS);
  const top=el('div',null,'top'),intro=el('div');
  add(intro,el('p','KF INSIGHT','eyebrow'),el('h1','Report Center'),el('p','Choose a category, preview the report and download a share-ready copy.','sub'));
  add(top,intro);if(data.demo)add(top,el('span','DEMO — fictional data','demo'));if(data.reference)add(top,el('span','HISTORICAL REFERENCE','demo'));add(app,top);
  const panel=el('div',null,'panel'),controls=el('div',null,'controls');
  add(panel,el('h2','Build your report'),controls);
  const field=(label,node)=>{const wrap=el('label',label);wrap.append(node);controls.append(wrap);return wrap;};
  const type=el('select');type.name='reportType';add(type,makeOption('stock','Stock Ageing'),makeOption('grn','GRN Quantities'));field('Report type',type);
  const category=el('select');category.name='category';CATEGORIES.forEach(c=>category.append(makeOption(c,c)));category.value='Work Wear';field('Category',category);
  const date=el('select');date.name='stockDate';const dates=[...new Set((data.stockSnapshots||[]).map(s=>s.date))].sort().reverse();dates.forEach(d=>date.append(makeOption(d,dateLabel(d))));if(!dates.length)date.append(makeOption('','No stock snapshots'));const dateField=field('Stock as at',date);
  const coverage=(data.grn?.coverage||[]).map(c=>c.month).sort(),complete=(data.grn?.coverage||[]).filter(c=>c.status==='complete').map(c=>c.month).sort(),last=complete.at(-1)||coverage.at(-1)||'2026-11';
  const from=el('input');from.type='month';from.name='from';from.value=addMonths(last,-11);const fromField=field('From month',from);
  const to=el('input');to.type='month';to.name='to';to.value=last;const toField=field('To month',to);
  const grouping=el('select');grouping.name='group';field('Breakdown by',grouping);
  function setGrouping(reset=false){const previous=grouping.value,options=type.value==='grn'?(data.reference?['category']:['category','department','location','itemCategory']):(data.reference?['department']:['department','location','itemCategory']);grouping.replaceChildren(...options.map(x=>makeOption(x,GROUP_LABELS[x])));if(!reset&&options.includes(previous))grouping.value=previous;}
  setGrouping(true);
  const presets=el('div',null,'presets');panel.append(el('p','Quick report selection','sub'),presets);
  const presetButtons=[];
  for(const c of CATEGORIES){
    const tile=el('div',null,'preset');tile.append(el('strong',c));const short=c==='RBL Mens Wear'?'RBL':c;
    for(const [t,label] of [['stock','Stock'],['grn','GRN']]){
      const b=el('button',label);b.type='button';b.setAttribute('aria-label',short+' '+label);b.addEventListener('click',()=>{category.value=c;type.value=t;setGrouping(true);update();});presetButtons.push({b,c,t});tile.append(b);
    }
    presets.append(tile);
  }
  add(app,panel);
  const result=el('div',null,'panel'),head=el('div',null,'top'),titleBox=el('div'),title=el('h2','Report preview'),desc=el('p','Only the report will be exported.','sub'),downloads=el('div',null,'downloads');
  add(titleBox,title,desc);add(head,titleBox,downloads);add(result,head);
  const metricRow=el('div',null,'summary'),metric=el('div',null,'metric'),metricLabel=el('small','TOTAL QUANTITY'),metricNumber=el('span');add(metric,metricLabel,metricNumber);metricRow.append(metric);result.append(metricRow);
  const warning=el('div',null,'warn'),preview=el('div',null,'preview'),accessible=el('div',null,'sr-only'),status=el('p','','status');status.setAttribute('role','status');add(result,warning,preview,accessible,status);app.append(result);add(root,style,app);
  let report=null,busy=false;
  const buttons=['png','jpg','pdf','xlsx'].map(format=>{const b=el('button','↓ '+(format==='xlsx'?'Excel (.xlsx)':format.toUpperCase()));b.type='button';b.addEventListener('click',async()=>{if(!report||busy)return;busy=true;syncButtons();status.textContent='Preparing '+format.toUpperCase()+'…';try{await downloadReport(report,format);status.textContent='Download prepared.';}catch(e){status.textContent=e.message;}finally{busy=false;syncButtons();}});downloads.append(b);return b;});
  const syncButtons=()=>buttons.forEach(b=>b.disabled=busy||!report?.canExport);
  function accessibleTable(r){const table=el('table'),thead=el('thead'),hr=el('tr');['Breakdown',...r.headers,'Total'].forEach(h=>hr.append(el('th',h)));thead.append(hr);table.append(thead);const body=el('tbody');for(const row of [...r.rows,{label:'Grand Total',values:r.totals,total:r.grandTotal}]){const tr=el('tr');[row.label,...row.values,row.total].forEach(v=>tr.append(el('td',v===null?'Unavailable':String(v))));body.append(tr);}table.append(body);accessible.replaceChildren(table);}
  function update(){
    presetButtons.forEach(({b,c,t})=>b.setAttribute('aria-pressed',String(c===category.value&&t===type.value)));
    dateField.hidden=type.value!=='stock';fromField.hidden=toField.hidden=type.value!=='grn';
    status.textContent='';preview.replaceChildren();accessible.replaceChildren();report=null;
    try{
      report=buildReport(data,{type:type.value,category:category.value,date:date.value,from:from.value,to:to.value,group:grouping.value});
      title.textContent=report.title;metricLabel.textContent=report.missing.length?'AVAILABLE PERIOD QUANTITY':'TOTAL QUANTITY';metricNumber.textContent=report.grandTotal.toLocaleString('en-US');warning.replaceChildren(...report.warnings.map(w=>el('p',w)));warning.hidden=!report.warnings.length;
      const canvas=renderReport(report,{scale:1,end:Math.min(report.rows.length,16),pages:Math.max(1,Math.ceil(report.rows.length/16))});desc.textContent=report.rows.length>16?'Preview: first 16 rows. Downloads contain the full report.':'Only the report will be exported.';canvas.setAttribute('aria-hidden','true');preview.append(canvas);accessibleTable(report);
    }catch(e){title.textContent='Report preview';metricNumber.textContent='—';warning.textContent=e.message;warning.hidden=false;report=null;}
    syncButtons();
  }
  type.addEventListener('change',()=>{setGrouping(true);update();});[category,date,from,to,grouping].forEach(n=>n.addEventListener('change',update));update();
  return ()=>root.replaceChildren();
}

/* Pure helpers for attendance imports. Input and output remain in memory. */
(function(root,factory){
  if(typeof module==='object' && module.exports) module.exports=factory();
  else root.ChlifeImportCore=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function(){
  'use strict';
  function normalizeName(value){return String(value==null?'':value).normalize('NFKC').replace(/\s+/gu,'').toLocaleLowerCase();}
  function distance(a,b){
    var prev=Array.from({length:b.length+1},function(_,i){return i;});
    for(var i=1;i<=a.length;i++){var next=[i];for(var j=1;j<=b.length;j++) next[j]=Math.min(next[j-1]+1,prev[j]+1,prev[j-1]+(a[i-1]===b[j-1]?0:1));prev=next;}return prev[b.length];
  }
  function matchName(name,roster){
    var n=normalizeName(name); if(!n||n.length>80) return {matched:null,candidates:[]};
    var exact=roster.filter(function(m){return normalizeName(m.name)===n;});
    if(exact.length===1) return {matched:exact[0],candidates:exact};
    if(exact.length) return {matched:null,candidates:exact};
    var suggested=roster.filter(function(m){var x=normalizeName(m.name);return x && x.length<=80 && Math.abs(n.length-x.length)<=1 && Math.max(n.length,x.length)>=2 && distance(n,x)<=1;});
    return {matched:null,candidates:suggested.slice(0,10)};
  }
  function attended(value){return /^(?:✓|✔|v|○|o|1|是|出席|有)$/i.test(String(value==null?'':value).normalize('NFKC').trim());}
  function parseTable(table,meetings){
    if(!Array.isArray(table)) return {kind:'unknown',rows:[]};
    for(var i=0;i<table.length;i++){
      var header=Array.isArray(table[i])?table[i]:[];
      var cells=header.map(function(x){return String(x==null?'':x).normalize('NFKC').trim();});
      var name=cells.findIndex(function(x){return /^(姓名|名字|name)$/i.test(x);});
      var group=cells.findIndex(function(x){return /^(群組|組別|group|age group)$/i.test(x);});
      var cols=[]; cells.forEach(function(c,j){if(meetings.indexOf(c)>=0) cols.push({name:c,index:j});});
      if(!cols.length||(name<0&&group<0)) continue;
      var kind=name>=0?'people':'statistics';
      var rows=table.slice(i+1).filter(Array.isArray).map(function(row){
        var title=String(row[kind==='people'?name:group]||'').trim();
        if(!title) return null;
        if(kind==='people'){var a={};cols.forEach(function(c){a[c.name]=attended(row[c.index]);});return {name:title,attendance:a};}
        var counts={}; cols.forEach(function(c){var raw=String(row[c.index]==null?'':row[c.index]).normalize('NFKC').trim();counts[c.name]=/^\d+$/.test(raw)?Number(raw):null;});return {group:title,counts:counts};
      }).filter(Boolean);
      return {kind:kind,rows:rows};
    }
    return {kind:'unknown',rows:[]};
  }
  function summarize(rows,meetings,groups){
    var counts={},byGroup={};meetings.forEach(function(m){counts[m]=0;});groups.forEach(function(g){byGroup[g]=0;});
    rows.forEach(function(r){meetings.forEach(function(m){if(r.attendance&&r.attendance[m]) counts[m]++;});if(r.attendance&&r.attendance['主日']&&r.member&&Object.prototype.hasOwnProperty.call(byGroup,r.member.group)) byGroup[r.member.group]++;});
    return {counts:counts,groups:byGroup};
  }
  return {normalizeName:normalizeName,matchName:matchName,attended:attended,parseTable:parseTable,summarize:summarize};
});

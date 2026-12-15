/* ----------------------------------------------------------------------------
   tracker-requests.js  -  the Declaration Tracker's request list, shared.

   Loaded by declaration-tracker.html and by the "Right now" band on locality
   pages (live.js), so both count the same requests as waiting.

   It holds the hand corrections the Tracker applies on top of the daily ledger
   (archive/ops-briefings/declaration-tracker.json) and the rule for which
   requests are still waiting. Hand corrections are made here, in this file.
---------------------------------------------------------------------------- */
(function () {
  "use strict";
  function daysBetween(a,b){ return Math.round((Date.parse(b+'T00:00:00Z')-Date.parse(a+'T00:00:00Z'))/864e5); }

  function isWaiting(r,last){
    return r.status==='open' || (r.status==='declared' && r.still_listed_after_declaration && r.last_seen>=last);
  }

  /* Manual updates from official releases and news reports, last entered Dec 15, 2026.
     Each entry steps aside once the daily ledger carries the same request or outcome.
     Delete this block when the ledger has caught up. */
  var FEMA_PR='https://www.fema.gov/press-release/';
  var OPENFEMA='https://www.fema.gov/api/open/v1/';
  var CO_GOV='https://governorsoffice.colorado.gov/governor/news/federal-public-assistance-approved-first-southwestern-colorado-flooding-disaster-second-major';
  var CO_POL='https://www.coloradopolitics.com/2026/12/02/fema-approves-one-colorado-flood-aid-request-rejects-another/';
  var NM_GOV='https://www.forth.news/lists/nmgov/ChfG3t6oQ5NW4yQgsPtN6';
  function rel(url,publisher,action,published,title){ return {url:url,publisher:publisher,action:action,published:published,title:title}; }
  function ofDeny(n,title){ return rel(OPENFEMA+'DeclarationDenials?$filter=declarationRequestNumber%20eq%20'+n,'OpenFEMA','denied','2026-12-02',title); }
  var AZ_SRC=[
    rel('https://ktar.com/?p=5937857','KTAR','announced','2026-12-03','Hobbs seeks federal disaster aid for Arizona communities still recovering from severe storms'),
    rel('https://www.fox10phoenix.com/news/verde-valley-flood-recovery-gov-hobbs-requests-fema-funds-15-5m-storm-damage','FOX 10 Phoenix','announced','2026-12-05','Verde Valley flood recovery: Gov. Hobbs requests FEMA funds for $15.5M in storm damage'),
    rel('https://www.azfamily.com/2026/12/08/hobbs-seeks-federal-assistance-verde-valley-flood-survivors-lean-volunteers/','azfamily','announced','2026-12-07','Hobbs seeks federal assistance as Verde Valley flood survivors lean on volunteers')
  ];

  /* Waiting requests that were decided Dec 2. Applied only while the ledger still shows them as open. */
  var CLOSE=[
    {id:'ne-dr-2026-08-31-appeal',set:{status:'turned_down',decision_date:'2026-12-02',denial_number:26094},
     src:ofDeny(26094,'OpenFEMA Declaration Denials, request 26094: Turndown, status date Dec. 2, 2026. No separate announcement found.')},
    {id:'id-dr-2026-10-02-appeal',set:{status:'turned_down',decision_date:'2026-12-02',denial_number:26109},
     src:ofDeny(26109,'OpenFEMA Declaration Denials, request 26109: Turndown, status date Dec. 2, 2026. No separate announcement found.')}
  ];

  /* Declaration numbers the ledger has swapped. OpenFEMA is the record. Applied only while the ledger still shows the old number. */
  var FIX=[
    {id:'ks-dr-2026-09-15',from:'DR-4965-KS',to:'DR-4958-KS'},
    {id:'ks-dr-2026-10-29-announced',from:'DR-4958-KS',to:'DR-4965-KS'},
    {id:'confederated-tribes-and-bands-of-the-yakama-nation-dr-2026-10-01',from:'DR-4962-WA',to:'DR-4961-WA'},
    {id:'confederated-tribes-of-the-colville-reservation-dr-2026-10-08',from:'DR-4961-WA',to:'DR-4962-WA'}
  ];

  /* Requests the ledger does not carry yet. */
  function added(id,code,requester,requested,incident,extra,srcs){
    return Object.assign({id:id,code:code,state:code,requester:requester,type:'DR',requested:requested,incident:incident,
      appeal:false,programs:[],status:'open',source:'manual',sources:srcs,declaration:null,decision_date:null},extra||{});
  }
  var ADD=[
    added('co-dr-2026-10-31','CO','Colorado','2026-10-31','Severe Storms, Flooding, Landslides, and Mudslides (Oct. 22-25)',
      {status:'declared',decision_date:'2026-12-01',declaration:{id:'DR-4966-CO'}},
      [rel('https://www.denver7.com/news/local-news/gov-polis-requests-major-presidential-disaster-declaration-for-southwestern-colorado-flood-recovery','Denver7','request','2026-10-31','Gov. Polis requests major presidential disaster declaration for southwestern Colorado flood recovery'),
       rel(CO_GOV,'Office of the Governor','approved','2026-12-02','Colorado governor release on the FEMA decisions for the two southwestern Colorado flood requests'),
       rel(CO_POL,'Colorado Politics','approved','2026-12-02','FEMA approves one Colorado flood aid request and rejects another')]),
    added('co-dr-2026-11-20','CO','Colorado','2026-11-20','Southwest Colorado and San Luis Valley Flooding',
      {status:'turned_down',decision_date:'2026-12-02',denial_number:26191},
      [rel('https://www.kktv.com/2026/11/20/gov-jared-polis-requests-2nd-major-disaster-declaration-over-southwest-colorado-flooding/','KKTV','request','2026-11-20','Gov. Jared Polis requests 2nd major disaster declaration over Southwest Colorado flooding'),
       rel(CO_GOV,'Office of the Governor','denied','2026-12-02','Colorado governor release on the FEMA decisions for the two southwestern Colorado flood requests'),
       rel(CO_POL,'Colorado Politics','denied','2026-12-02','FEMA approves one Colorado flood aid request and rejects another')]),
    added('az-dr-2026-11-17-navajo','AZ','Navajo Nation','2026-11-17','Navajo Nation Severe Weather and Flooding (September 2026)',
      {status:'turned_down',decision_date:'2026-12-02',denial_number:26190,tribe:'Navajo Nation'},
      [rel('https://www.kuer.org/science-environment/2026-12-08/tribal-communities-long-slow-recovery-four-corners-flooding','KUER','announced','2026-12-08','KUER report: Navajo Nation President asks for a major disaster declaration after September flooding'),
       rel('https://www.kjzz.org/text/indigenous-affairs/2026-12-10/trump-administration-denies-navajo-nation-request-for-september-flood-support','KJZZ','denied','2026-12-10','Trump administration denies Navajo Nation request for September flood support')]),
    added('il-dr-2026-11-05-appeal','IL','Illinois','2026-11-05','Severe Storms, Straight-line Winds, Tornadoes, and Flooding (Aug. 11-16)',
      {appeal:true,status:'turned_down',decision_date:'2026-12-02',denial_number:26158,appealed_denial_number:26158},
      [rel('https://www.wglt.org/illinois/2026-11-06/pritzker-appeals-femas-decision-to-deny-illinois-disaster-aid','WGLT','announced','2026-11-06','Pritzker appeals FEMA’s decision to deny Illinois disaster aid'),
       rel('https://capitolnewsillinois.com/news/trump-administration-denies-illinois-appeal-for-disaster-relief-from-august-storms/','Capitol News Illinois','denied','2026-12-02','Trump administration denies Illinois’ appeal for disaster relief from August storms')]),
    added('fl-dr-2026-11-09','FL','Florida','2026-11-09','Severe Storms and Flooding (from Oct. 31)',
      {status:'declared',decision_date:'2026-11-24',declaration:{id:'DR-4956-FL'}},
      [rel('https://haridopolos.house.gov/sites/evo-subsites/haridopolos.house.gov/files/evo-media-document/expedited-major-disaster-declaration-request-2026-fall-flooding-compressed.pdf','Office of the Governor','request','2026-11-09','Request for Expedited Major Disaster Declaration, 2026 Fall Flooding'),
       rel(FEMA_PR+'20261124/president-donald-j-trump-approves-major-disaster-declaration-florida','FEMA','approved','2026-11-24','President Donald J. Trump Approves Major Disaster Declaration for Florida')]),
    added('fl-dr-2026-11-23','FL','Florida','2026-11-23','Severe Storms and Flooding (from Nov. 16)',
      {status:'declared',decision_date:'2026-11-26',declaration:{id:'DR-4957-FL'}},
      [rel(FEMA_PR+'20261127/president-donald-j-trump-approves-major-disaster-declaration-florida','FEMA','approved','2026-11-27','President Donald J. Trump Approves Major Disaster Declaration for Florida')]),
    added('ia-em-2026-11-24','IA','Iowa','2026-11-24','Munitions Detonation at the Iowa Army Ammunition Plant',
      {type:'EM',status:'declared',decision_date:'2026-11-24',declaration:{id:'EM-3661-IA'}},
      [rel('https://www.fema.gov/disaster/3661','FEMA','approved','2026-11-24','Iowa Munitions Detonation, EM-3661-IA')]),
    added('nm-dr-2026-10-23','NM','New Mexico','2026-10-23','Severe Storms and Flooding Associated with Hurricane Polo (Sept. 20 to Oct. 2)',
      {status:'declared',decision_date:'2026-12-01',declaration:{id:'DR-4964-NM'}},
      [rel(FEMA_PR+'20261202/president-donald-j-trump-approves-major-disaster-declaration-new-mexico','FEMA','approved','2026-12-02','President Donald J. Trump Approves Major Disaster Declaration for New Mexico')]),
    added('nm-dr-2026-10-31','NM','New Mexico','2026-10-31','Severe Storms, Tornadoes, Wind Damage, and Flooding (Oct. 22-30)',
      {status:'denied_per_source',decision_date:'2026-12-02'},
      [rel(NM_GOV,'Office of the Governor','announced','2026-12-03','FEMA rejects New Mexico’s request for October flooding disaster relief'),
       rel('https://sourcenm.com/2026/12/03/new-mexico-governor-and-san-juan-county-officials-criticize-fema-for-denying-aid-requests/','Source NM','announced','2026-12-03','New Mexico governor and San Juan County officials criticize FEMA for denying aid requests')]),
    added('az-dr-2026-11-30-a','AZ','Arizona','2026-11-30','Severe Storms and Flooding in Coconino, Mohave and Yavapai counties (Oct. 30 to Nov. 3), request 1 of 2 filed Nov. 30',{programs:['IA','PA']},AZ_SRC),
    added('az-dr-2026-11-30-b','AZ','Arizona','2026-11-30','Severe Storms and Flooding in Coconino, Mohave and Yavapai counties (Oct. 30 to Nov. 3), request 2 of 2 filed Nov. 30',{programs:['IA','PA']},AZ_SRC)
  ];

  function same(a,r){
    if(a.declaration && r.declaration && r.declaration.id===a.declaration.id) return true;
    /* An appeal the ledger found in OpenFEMA carries the number it appeals, not a filing date. */
    if(a.appeal && a.denial_number && r.appealed_denial_number===a.denial_number) return true;
    if(!r.requested) return false;
    return r.requester===a.requester && r.type===a.type && !!r.appeal===a.appeal && Math.abs(daysBetween(a.requested,r.requested))<=3;
  }
  /* A row the ledger found in OpenFEMA alone lacks what a release says: the
     filing date for a declaration or appeal, readable wording, the links. */
  function fill(r,a){
    var o=Object.assign({},r), urls={};
    if(!o.requested && a.requested){ o.requested=a.requested; o.requested_dates_listed=[a.requested]; }
    if(a.incident) o.incident=a.incident;
    (o.sources||[]).forEach(function(s){ urls[s.url]=1; });
    o.sources=(o.sources||[]).concat((a.sources||[]).filter(function(s){ return !urls[s.url]; }));
    if(o.requested && o.decision_date) o.days=daysBetween(o.requested,o.decision_date);
    if((a.sources||[]).length) o.source='manual';  /* now backed by the linked releases */
    return o;
  }
  function settle(r,set,src){
    var o=Object.assign({},r,set,{sources:(r.sources||[]).concat(src?[src]:[])});
    o.days=daysBetween(o.requested,o.decision_date);
    return o;
  }
  function applyManual(data){
    var applied=0, led=data.requests||[];
    var reqs=led.map(function(r){
      var o=r;
      var f=FIX.filter(function(x){ return x.id===r.id; })[0];
      if(f && o.declaration && o.declaration.id===f.from){
        o=Object.assign({},o,{declaration:Object.assign({},o.declaration,{id:f.to})});
        applied++;
      }
      var c=CLOSE.filter(function(x){ return x.id===r.id; })[0];
      if(c && o.status==='open'){ o=settle(o,c.set,c.src); applied++; }
      return o;
    });
    var claimed={};
    ADD.forEach(function(a){
      var i=-1;
      for(var k=0;k<led.length && i<0;k++){ if(!claimed[k] && same(a,led[k])) i=k; }
      if(i>=0){
        claimed[i]=true;
        if(reqs[i].source==='openfema'){ reqs[i]=fill(reqs[i],a); applied++; }
        if(reqs[i].status==='open' && a.status!=='open'){
          var set={status:a.status,decision_date:a.decision_date};
          if(a.declaration) set.declaration=a.declaration;
          if(a.denial_number) set.denial_number=a.denial_number;
          reqs[i]=settle(reqs[i],set,a.sources[a.sources.length-1]);
          applied++;
        }
        return;
      }
      applied++;
      reqs.push(Object.assign({},a,{days:daysBetween(a.requested,a.decision_date||data.as_of)}));
    });
    return Object.assign({},data,{requests:reqs,manual_applied:applied});
  }

  window.DDTracker = { applyManual: applyManual, isWaiting: isWaiting };
})();

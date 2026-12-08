const regular=new Set(['Xanax Insurance','Happy Jump Insurance','Candy Jump Insurance','Ecstasy Insurance']);
export function displayPolicy(p,now=Date.now()){
 const hours=regular.has(p.policy_type)?2:p.policy_type==='7 Day Xanax Insurance'?168:null;
 if(hours===null)return {...p};
 const start=Date.parse(p.purchased_at);let end=Date.parse(p.expires_at);
 if(p.expires_at==null&&Number.isFinite(start))end=start+hours*3600000;
 const valid=Number.isFinite(start)&&Number.isFinite(end)&&end>start;
 let status=p.status;
 if(String(status).toLowerCase()==='active')status=!valid?'Coverage unavailable':now<start?'Not started':now>=end?'Expired':'Active';
 return {...p,expires_at:valid?new Date(end).toISOString():p.expires_at,status};
}
export function coverageRows(rows,now=Date.now()){return rows.filter(p=>regular.has(p.policy_type)||p.policy_type==='7 Day Xanax Insurance').map(p=>displayPolicy(p,now)).filter(p=>p.status==='Active');}
export function historyRows(rows,historical,now=Date.now()){return [...rows.map(p=>displayPolicy(p,now)),...historical.map(p=>({...p,status:'Historical'}))];}

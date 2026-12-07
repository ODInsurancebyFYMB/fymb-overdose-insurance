export const paymentSite='https://odinsurancebyfymb.github.io/fymb-overdose-insurance/index.html';
export const offers=Object.freeze([['Xanax Insurance','33 Xanax per unit'],['Happy Jump Insurance','30 Xanax + 1 EDVD + 1 Ecstasy per unit'],['Candy Jump Insurance','30 Pixie Sticks + 2 Ecstasy per unit'],['Ecstasy Insurance','20 Xanax per unit'],['7 Day Xanax Insurance','37 Xanax per qualifying Xanax overdose; premium 24 Xanax']]);
export function refreshDelay(expiry,now=Date.now()){if(!Number.isFinite(expiry)||expiry<=now)throw Error('Session expired or invalid');return Math.min(2147483647,Math.max(1000,expiry-now-120000));}
export function claimCandidates(policies,now=Date.now()){return policies.filter(p=>String(p.status).toLowerCase()==='active'&&Date.parse(p.expires_at)>now);}
export function lottoEligible(p){return !!p&&offers.slice(0,4).some(([name])=>name===p.policy_type);}

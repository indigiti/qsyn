/** Fast, timezone-independent gate for regular NSE/BSE index sessions.
 *  India Standard Time has a fixed UTC+05:30 offset (no DST).
 *  This only suppresses needless reconnects outside standard weekdays;
 *  it does not attest exchange holidays or the Upstox provider's live state.
 */
export function inRegularIndexSession(now=new Date()){
  const ist=new Date(now.getTime()+330*60000);
  const day=ist.getUTCDay();
  const minute=ist.getUTCHours()*60+ist.getUTCMinutes();
  return day>=1&&day<=5&&minute>=9*60+15&&minute<15*60+30;
}

/** Resolve a fresh IST session date, independent of cached authorization metadata. */
export function indexHistoryDay(now=new Date()){
  const ist=new Date(now.getTime()+330*60000);
  const weekday=ist.getUTCDay();
  const minute=ist.getUTCHours()*60+ist.getUTCMinutes();
  if(weekday>=1&&weekday<=5&&minute>=555)return ist.toISOString().slice(0,10);
  ist.setUTCDate(ist.getUTCDate()-1);
  while(ist.getUTCDay()===0||ist.getUTCDay()===6)ist.setUTCDate(ist.getUTCDate()-1);
  return ist.toISOString().slice(0,10);
}

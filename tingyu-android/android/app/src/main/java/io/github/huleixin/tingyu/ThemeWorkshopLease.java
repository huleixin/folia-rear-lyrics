package io.github.huleixin.tingyu;
/** A short, in-memory lease only for an exact first-party theme build receipt.
 * Profile identity is established only by init; same-profile resume after pause may
 * start a new receipt, but stale/mixed profiles cannot borrow a prior init. */
final class ThemeWorkshopLease {
 private final long ttl;
 // Only the exact native init/resume may open a short first-frame hold. Reads and
 // retries do not extend it, and it is not a capability or authorization lease.
 static final long STARTUP_PENDING_MS=6_000;
 private int nativeUid=-1,leaseUid=-1;
 private long until,startupUntil;
 private boolean active;
 private String nativeProfile;
 ThemeWorkshopLease(long ttl){this.ttl=ttl;}
 boolean live(long now){return active&&nativeUid>=0&&nativeUid==leaseUid&&nativeProfile!=null&&now<until;}
 boolean nativeEvent(int uid,String profile,boolean start,boolean paused,long now){
  boolean before=live(now);
  if(profile==null){reset();}
  else if(start&&!paused){
   boolean duplicate=active&&uid==nativeUid&&profile.equals(nativeProfile)&&leaseUid<0&&startupUntil>0;
   invalidate();nativeUid=uid;nativeProfile=profile;active=true;
   if(!duplicate)startupUntil=now+STARTUP_PENDING_MS;
  }
  else if(uid==nativeUid&&profile.equals(nativeProfile)){
   if(paused){invalidate();active=false;startupUntil=0;}else {if(!active)startupUntil=now+STARTUP_PENDING_MS;active=true;}
  }
  return before!=live(now);
 }
 boolean receipt(int uid,String profile,long now){
  boolean before=live(now);
  if(uid==nativeUid&&active&&profile!=null&&profile.equals(nativeProfile)){leaseUid=uid;renew(now);}
  else if(uid==nativeUid){invalidate();startupUntil=0;}
  return before!=live(now);
 }
 boolean matchesProfile(String profile,long now){return live(now)&&profile.equals(nativeProfile);}
 boolean authorized(int uid,long now,boolean extend){if(!live(now)||uid!=leaseUid)return false;if(extend)renew(now);return true;}
 /** Merely permits suppressing a wrong first frame; never authenticates a descriptor. */
 boolean startupPending(int uid,long now){return active&&nativeProfile!=null&&uid==nativeUid&&uid>=0&&now<startupUntil;}
 boolean awaitingReceipt(int uid,long now){return startupPending(uid,now)&&!live(now)&&leaseUid<0;}
 void finishStartup(int uid){if(uid==nativeUid)startupUntil=0;}
 void expire(long now){if(now>=until){invalidate();startupUntil=0;}}
 void reset(){nativeUid=-1;nativeProfile=null;active=false;startupUntil=0;invalidate();}
 private void invalidate(){leaseUid=-1;until=0;}
 private void renew(long now){until=now+ttl;}
}

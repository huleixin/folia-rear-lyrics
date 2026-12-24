package io.github.huleixin.tingyu;
/** A short, in-memory lease only for an exact first-party theme build receipt.
 * Profile identity is established only by init; same-profile resume after pause may
 * start a new receipt, but stale/mixed profiles cannot borrow a prior init. */
final class ThemeWorkshopLease {
 private final long ttl;
 private int nativeUid=-1,leaseUid=-1;
 private long until;
 private boolean active;
 private String nativeProfile;
 ThemeWorkshopLease(long ttl){this.ttl=ttl;}
 boolean live(long now){return active&&nativeUid>=0&&nativeUid==leaseUid&&nativeProfile!=null&&now<until;}
 boolean nativeEvent(int uid,String profile,boolean start,boolean paused,long now){
  boolean before=live(now);
  if(profile==null){reset();}
  else if(start&&!paused){invalidate();nativeUid=uid;nativeProfile=profile;active=true;}
  else if(uid==nativeUid&&profile.equals(nativeProfile)){
   if(paused){invalidate();active=false;}else active=true;
  }
  return before!=live(now);
 }
 boolean receipt(int uid,String profile,long now){
  boolean before=live(now);
  if(uid==nativeUid&&active&&profile!=null&&profile.equals(nativeProfile)){leaseUid=uid;renew(now);}
  else if(uid==nativeUid)invalidate();
  return before!=live(now);
 }
 boolean matchesProfile(String profile,long now){return live(now)&&profile.equals(nativeProfile);}
 boolean authorized(int uid,long now,boolean extend){if(!live(now)||uid!=leaseUid)return false;if(extend)renew(now);return true;}
 void expire(long now){if(now>=until)invalidate();}
 void reset(){nativeUid=-1;nativeProfile=null;active=false;invalidate();}
 private void invalidate(){leaseUid=-1;until=0;}
 private void renew(long now){until=now+ttl;}
}

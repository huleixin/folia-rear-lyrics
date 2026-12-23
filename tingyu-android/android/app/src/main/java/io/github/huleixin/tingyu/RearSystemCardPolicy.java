package io.github.huleixin.tingyu;

// android/app/src/main/java/io/github/huleixin/tingyu/RearSystemCardPolicy.java
/** Business ownership and native navigation slot are separate from MediaController readiness. */
final class RearSystemCardPolicy {
    /**
     * 身份判定只看「是不是听屿的中央音乐槽」，不再要求面板 x(activated) 已经为真。
     * 系统在滑下手势结束前 x 一直是 false，等它变 true 时原生卡片已经画出来了，
     * 这正是 LSP 模式下滑入先闪原生控件的原因。x 只继续用于 acquire（暂停原生渲染）的门槛。
     */
    static boolean eligible(String pkg,String business,String creator,String mediaPackage,boolean center,boolean active,boolean bound){
        return "unified.music".equals(pkg)&&"music".equals(business)
            &&RearHostContract.APP.equals(mediaPackage)
            &&(RearHostContract.APP.equals(creator)||"unified.music".equals(creator))&&center&&bound;
    }
    /** Registered business can remain available while collapsed; this is not a rendered frame. */
    static boolean registered(String pkg,String business,String creator,String mediaPackage,boolean serviceEnabled){
        return serviceEnabled&&eligible(pkg,business,creator,mediaPackage,true,true,true);
    }
    private RearSystemCardPolicy(){}
}

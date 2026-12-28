// Modified fixed stage settings. Original code by Yekong, AGPL-3.0.
const zh=label=>({'zh-CN':label});
const select=(key,label,options)=>({key,label:zh(label),type:'select',defaultValue:options[0][0],options:options.map(([value,title])=>({value,label:zh(title)}))});
export const settings=[
 {key:'transparentBackground',label:zh('\u900f\u660e\u80cc\u666f'),type:'boolean',defaultValue:false},
 select('source','\u8282\u594f\u6f14\u51fa',[['auto','\u81ea\u52a8'],['beat','\u80fd\u91cf\u8054\u52a8'],['off','\u5173\u95ed\u8dc3\u8fc1']]),
 select('intensity','\u6f14\u51fa\u5f3a\u5ea6',[['normal','\u6807\u51c6'],['still','\u9759\u8bfb'],['cinema','\u5f71\u9662']]),
 {key:'link',label:zh('\u91cd\u9022\u8fde\u7ebf'),type:'boolean',defaultValue:true},
 {key:'upcoming',label:zh('\u4e0b\u4e00\u53e5\u9884\u544a'),type:'boolean',defaultValue:true},
 select('palette','\u914d\u8272',[['theme','\u8ddf\u968f\u4e3b\u9898'],['brass','\u590d\u53e4\u9ec4\u94dc']]),
 select('world','\u7a97\u5916\u4e16\u754c',[['orbit','\u661f\u9645\u5de1\u822a'],['snow-city','\u96ea\u591c\u7ad9'],['cloud-harbor','\u4e91\u6d77\u6e2f'],['clock-city','\u65f6\u5149\u57ce']]),
 select('stars','\u661f\u70b9\u6570\u91cf',[['48','48'],['0','0'],['24','24'],['96','96']]),
];

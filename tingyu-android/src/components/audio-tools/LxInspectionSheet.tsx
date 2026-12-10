import {useState} from 'react';
import OperationPanel from '../shared/OperationPanel';
import type {LxInspection} from '../../services/lxSource/inspection';
export const inspectionLabels={success:'通过',failed:'失败','not-tested':'未检测','not-applicable':'不适用',cancelled:'已取消'};
export default function LxInspectionSheet({name,report,onClose}:{name:string;report:LxInspection|null;onClose:()=>void}){
    const [diagnostic,setDiagnostic]=useState(false);
    return <OperationPanel id="lx-inspection" onClose={()=>{setDiagnostic(false);onClose();}} onAction={()=>setDiagnostic(true)} panel={report?{
        kind:'sheet',title:diagnostic?'检测诊断详情':'音源检测结果',subtitle:`${name} · ${new Date(report.at).toLocaleString()}`,
        blocks:[...report.items.map(item=>({kind:'note' as const,id:item.id,text:`${item.title}：${inspectionLabels[item.result]}\n${item.detail}`,tone:item.result==='failed'?'error' as const:'muted' as const})),
            {kind:'note',id:'scope',text:'初始化及声明能力不代表实际播放成功；本次未验证所有歌曲、平台或音质。'},
            ...(!diagnostic?[{kind:'actions' as const,id:'diagnostic',items:[{id:'diagnostic',label:'查看诊断详情'}]}]:[{kind:'note' as const,id:'diagnostic-time',text:`脚本检测时间：${report.at}。详细网络及播放器事件保留在使用说明与诊断中。`}])],
    }:null}/>;
}

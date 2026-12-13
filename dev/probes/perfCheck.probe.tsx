import {useState} from 'react';
import PerfCheckApp from '../../src/components/perfCheck/PerfCheckApp';
import type {ProbeDefinition} from './definition';
// Real fixture renderer and runner. No account, song service or production storage is needed.
function PerfCheckProbe(){
    const [open,setOpen]=useState(false);
    return <main><button type="button" disabled={open} onClick={()=>setOpen(true)}>开始检测</button>
        {open&&<PerfCheckApp embedded onClose={()=>setOpen(false)}/>}</main>;
}
const definition:ProbeDefinition={id:'perfCheck',title:'设备性能检测真实舞台',description:'真实画布、阶段与报告；完成后释放测试舞台，确认前不持久化。',Component:PerfCheckProbe};
export default definition;

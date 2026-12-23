import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { machiFrontInteractionAllowed } from '../../../src/components/visualizer/machi/interactionContext';
import { MachiCamera } from '../../../src/components/visualizer/machi/engine/camera';
import { DEFAULT_MACHI_VIEW } from '../../../src/components/visualizer/machi/types';
import { normalizeMachiTuning, rebaseMachiTemporaryDraft } from '../../../src/components/visualizer/machi/machiTuning';
import { collectMachiLettering } from '../../../src/components/visualizer/machi/engine/rearFraming';

const frame = { points:[new THREE.Vector3(-10,-3,-4),new THREE.Vector3(10,6,4)], view:{azimuth:.35,elevation:.6,zoom:1.3} };
const target = { ...DEFAULT_MACHI_VIEW, azimuth:27, elevation:7, zoom:1.5,panX:1.5,panZ:-1 };
const settle = (camera:MachiCamera, n=480) => { for (let i=0;i<n;i++) {camera.update(1/60,0);camera.rendered();} };
afterEach(()=>vi.useRealTimers());
describe('Machi live camera framing',()=>{
    it('default is temporary, no wake while waiting, then returns exactly after idle timer',()=>{
        vi.useFakeTimers();
        const camera=new MachiCamera(), wake=vi.fn(), save=vi.fn();
        camera.onWake=wake; camera.onCommit=save; camera.setFraming(frame,null);
        camera.previewOffset(target,true); camera.rendered();
        expect(camera.offset().azimuth).toBeCloseTo(27);
        expect(camera.busy).toBe(false);
        wake.mockClear();
        vi.advanceTimersByTime(7999);
        expect(wake).not.toHaveBeenCalled();
        expect(camera.offset().azimuth).toBeCloseTo(27);
        vi.advanceTimersByTime(1);
        expect(wake).toHaveBeenCalledTimes(1);
        expect(camera.busy).toBe(true);
        settle(camera);
        expect(camera.offset().azimuth).toBeCloseTo(0,2);
        expect(camera.offset().zoom).toBeCloseTo(1,2);
        expect(save).not.toHaveBeenCalled();
        camera.dispose();
    });

    it('new temporary adjustment interrupts return and starts a new wait',()=>{
        vi.useFakeTimers();
        const camera=new MachiCamera();
        camera.setFraming(frame,null); camera.previewOffset(target,true);
        vi.advanceTimersByTime(8000); camera.update(.2,0);
        camera.previewOffset({...target,azimuth:-20},true);
        vi.advanceTimersByTime(7999);
        expect(camera.offset().azimuth).toBeCloseTo(-20);
        camera.dispose();
        expect(vi.getTimerCount()).toBe(0);
    });

    it('custom perspective saves only on release; a different scene uses its own view',()=>{
        const camera=new MachiCamera(),save=vi.fn();
        camera.onCommit=save; camera.setFraming(frame,DEFAULT_MACHI_VIEW);
        camera.previewOffset(target,false);
        expect(save).not.toHaveBeenCalled();
        camera.previewOffset(target,true);
        expect(save).toHaveBeenCalledWith(target);
        camera.setFraming(frame,null);
        expect(camera.offset().azimuth).toBeCloseTo(0);
        camera.setFraming(frame,target);
        expect(camera.offset().azimuth).toBeCloseTo(27);
        camera.dispose();
    });

    it('follow-mode or no supported writeback holds a local custom view until reset and never persists',()=>{
        vi.useFakeTimers();
        const camera=new MachiCamera(),save=vi.fn();
        camera.onCommit=save; camera.setFraming(frame,target); camera.setPersistence(false);
        camera.previewOffset({...target,azimuth:-25},true);
        expect(camera.offset().azimuth).toBeCloseTo(-25);
        expect(save).not.toHaveBeenCalled();
        vi.advanceTimersByTime(12000); settle(camera);
        expect(camera.offset().azimuth).toBeCloseTo(-25,2);
        camera.resetFraming();settle(camera);
        expect(camera.offset().azimuth).toBeCloseTo(27,2);
        camera.dispose();
    });

    it('attitude affects the actual 3D camera but cannot change saved framing',()=>{
        const camera=new MachiCamera(),save=vi.fn();
        camera.onCommit=save; camera.setFraming(frame,target);
        camera.setGravity({azimuth:5,elevation:-3}); settle(camera,90);
        expect(camera.offset().azimuth).toBeCloseTo(32,1);
        expect(camera.offset().elevation).toBeCloseTo(4,1);
        expect(camera.editableOffset()).toEqual(target);
        expect(save).not.toHaveBeenCalled();
        camera.setGravity({azimuth:0,elevation:0}); settle(camera,120);
        expect(camera.offset().azimuth).toBeCloseTo(27,1);
        camera.dispose();
    });

    it('rear signs keep their geometric safe area while allowing meaningful azimuth change',()=>{
        const camera=new MachiCamera();
        camera.setFraming(frame,null);
        const sign = new THREE.Mesh(new THREE.PlaneGeometry(7,3));
        sign.userData.machiLettering=true; sign.position.y=1;
        const faces = collectMachiLettering(sign), safe={left:.31,top:.025,width:.665,height:.95};
        camera.setRearArea(safe,faces);
        camera.setAspect(347,212);
        camera.previewOffset(target,false);
        camera.fitRearLettering();
        expect(camera.offset().azimuth).toBeGreaterThan(15);
        for (const corner of faces[0].corners) {
            const projected=corner.clone().project(camera.camera);
            expect((projected.x+1)/2).toBeGreaterThanOrEqual(safe.left-1e-7);
            expect((projected.x+1)/2).toBeLessThanOrEqual(safe.left+safe.width+1e-7);
        }
        camera.dispose();
    });

    it('retained, covered, preparing, settings or inactive routes cannot acquire live input',()=>{
        const live={view:'player',settingsOpen:false,settingsSubview:false,playerPanel:false,external:false};
        expect(machiFrontInteractionAllowed(live)).toBe(true);
        for (const flag of ['settingsOpen','settingsSubview','playerPanel','external','covered','preparing'] as const) {
            expect(machiFrontInteractionAllowed({...live,[flag]:true})).toBe(false);
        }
        for(const view of ['home','search','library','lattice','settings'])
            expect(machiFrontInteractionAllowed({...live,view})).toBe(false);
    });

    it('does not repeatedly integrate attached but idle OrbitControls',()=>{
        const camera=new MachiCamera();
        camera.setFraming(frame,null);
        const control={target:new THREE.Vector3(),update:vi.fn(()=>false)};
        const internals = camera as unknown as {controls:typeof control|null;reportPending:boolean};
        internals.controls=control; camera.rendered();
        for(let i=0;i<120;i++)camera.update(1/120,1/120);
        expect(control.update).not.toHaveBeenCalled();
        internals.reportPending=true;
        camera.update(1/120,1/120);
        expect(control.update).toHaveBeenCalledTimes(2);
        camera.update(1/120,1/120);
        expect(control.update).toHaveBeenCalledTimes(2);
        internals.controls=null; camera.dispose();
    });

    it('default temporary manual anchor retains live gravity during 8-second hold; samples never restart timer',()=>{
        vi.useFakeTimers();
        const camera=new MachiCamera(),save=vi.fn(); camera.onCommit=save;
        camera.setFraming(frame,null);camera.setGravity({azimuth:4,elevation:1});settle(camera,120);
        camera.previewOffset(target,true);
        expect(camera.editableOffset().azimuth).toBe(27);
        expect(camera.offset().azimuth).toBeCloseTo(31,1);
        for (let t=0;t<7;t++){
            camera.setGravity({azimuth:t%2?4:-4,elevation:1});
            settle(camera,60);vi.advanceTimersByTime(1000);
            expect(camera.editableOffset()).toEqual(target);
            expect(camera.offset().azimuth).toBeCloseTo(27+(t%2?4:-4),1);
        }
        camera.setGravity({azimuth:3,elevation:1});settle(camera,60);
        vi.advanceTimersByTime(1000);settle(camera,480);
        expect(camera.editableOffset().azimuth).toBeCloseTo(0,1);
        expect(camera.offset().azimuth).toBeCloseTo(3,1);
        expect(save).not.toHaveBeenCalled();camera.dispose();
    });

    it('freezes gravity/auto while adjusting a slider, resumes both around exact manual custom value',()=>{
        const camera=new MachiCamera(),save=vi.fn();camera.onCommit=save;camera.setFraming(frame,target);
        camera.setMotion(true);camera.setGravity({azimuth:3,elevation:1});
        for(let i=0;i<240;i++)camera.update(1/60,1/60);
        const after={...target,azimuth:35,zoom:1.3};
        camera.previewOffset(after,false);const visible=camera.offset();
        camera.setGravity({azimuth:-4,elevation:-2});
        for(let i=0;i<120;i++)camera.update(1/60,1/60);
        expect(camera.offset().azimuth).toBeCloseTo(visible.azimuth,4);
        expect(camera.editableOffset()).toEqual(after);expect(save).not.toHaveBeenCalled();
        camera.previewOffset(after,true);expect(save).toHaveBeenCalledTimes(1);expect(save).toHaveBeenCalledWith(after);
        for(let i=0;i<180;i++)camera.update(1/60,1/60);
        expect(camera.editableOffset()).toEqual(after);
        camera.setMotion(false);camera.setGravity({azimuth:0,elevation:0});
        for(let i=0;i<480;i++)camera.update(1/60,1/60);
        expect(camera.offset().azimuth).toBeCloseTo(35,1);expect(camera.offset().zoom).toBeCloseTo(1.3,2);
        expect(save).toHaveBeenCalledTimes(1);camera.dispose();
    });

    it('rear session fix holds temporary default composition without a reverse profile write',()=>{
        vi.useFakeTimers();const camera=new MachiCamera(),save=vi.fn();camera.onCommit=save;
        camera.setFraming(frame,null);camera.setPersistence(false);
        camera.previewOffset(target,true);camera.fixTemporary();vi.advanceTimersByTime(12000);settle(camera);
        expect(camera.editableOffset()).toEqual(target);expect(camera.offset().azimuth).toBeCloseTo(27);
        camera.setGravity({azimuth:-3,elevation:1});settle(camera,120);
        expect(camera.offset().azimuth).toBeCloseTo(24,1);expect(camera.editableOffset()).toEqual(target);
        camera.resetFraming();settle(camera,480);
        expect(camera.editableOffset().azimuth).toBeCloseTo(0);expect(save).not.toHaveBeenCalled();camera.dispose();
    });

    it('rear starts manual interaction from the achievable safe angle rather than an unreachable saved front preference',()=>{
        const camera=new MachiCamera(),save=vi.fn();camera.onCommit=save;camera.setPersistence(false);
        const preference={...target,azimuth:70};
        camera.setFraming(frame,preference);
        const sign=new THREE.Mesh(new THREE.PlaneGeometry(7,3));sign.userData.machiLettering=true;
        camera.setRearArea({left:.31,top:.025,width:.665,height:.95},collectMachiLettering(sign));
        const reachable=camera.editableOffset().azimuth;
        expect(reachable).toBeLessThan(70);expect(reachable).toBeCloseTo(camera.offset().azimuth,2);
        camera.previewOffset({...camera.editableOffset(),azimuth:reachable-10},true);
        expect(camera.offset().azimuth).toBeCloseTo(reachable-10,2);expect(save).not.toHaveBeenCalled();
        expect(preference.azimuth).toBe(70);camera.dispose();
    });

    it('rear heartbeat cannot erase a temporary setting, but actual phone field changes replace only that override',()=>{
        const previous=normalizeMachiTuning({camera:'custom',views:{konbini:target}});
        const draft={motion:true,parallaxEnabled:true};
        expect(rebaseMachiTemporaryDraft(previous,JSON.parse(JSON.stringify(previous)),draft,'konbini'))
            .toEqual({draft,cameraChanged:false});
        const changed={...previous,parallaxEnabled:true};
        expect(rebaseMachiTemporaryDraft(previous,changed,draft,'konbini')).toEqual({draft:{motion:true},cameraChanged:false});
        const other={...previous,views:{...previous.views,station:{...target,azimuth:20}}};
        expect(rebaseMachiTemporaryDraft(previous,other,draft,'konbini').cameraChanged).toBe(false);
        const here={...previous,views:{...previous.views,konbini:{...target,azimuth:20}}};
        expect(rebaseMachiTemporaryDraft(previous,here,draft,'konbini').cameraChanged).toBe(true);
    });

    it('legacy settings never autoenable a sensor and malformed new values clamp',()=>{
        expect(normalizeMachiTuning({camera:'custom'}).parallaxEnabled).toBe(false);
        expect(normalizeMachiTuning({parallaxEnabled:true,parallaxStrength:99}).parallaxStrength).toBe(1);
        expect(normalizeMachiTuning({parallaxEnabled:'true'}).parallaxEnabled).toBe(false);
    });
});

// Theme publication is independent of APK builds and never rewrites app resources.
import './buildThemeStage.mjs';
import {execFileSync}from'node:child_process';import{fileURLToPath}from'node:url';import path from'node:path';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../..');execFileSync('python',['-X','utf8','dev/build/packageThemeVisualStandalone.py'],{cwd:root,stdio:'inherit'});

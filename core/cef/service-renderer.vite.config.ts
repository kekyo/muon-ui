// muon - Multi-platform GUI application framework that uses CEF as its backend
// Copyright (c) Kouji Matsui. (@kekyo@mi.kekyo.net)
// Under MIT.
// https://github.com/kekyo/muon-ui

import { readFile } from 'node:fs/promises';
import { runScriptOnceToText, type FunCityLogEntry } from 'funcity';
import prettierMax from 'prettier-max';
import { defineConfig } from 'vite';
import { muonServiceRendererBuildOptions } from '../common/build-service-renderer.mjs';

export default defineConfig({
  plugins: [
    prettierMax(),
    {
      name: 'muon-service-native-setup',
      async generateBundle(_options, bundle) {
        const chunks = Object.values(bundle).filter(
          (entry) => entry.type === 'chunk'
        );
        if (chunks.length !== 1)
          throw new Error('Expected one service renderer chunk');
        const code = chunks[0]!.code;
        if (code.includes(')MUON_SERVICE"'))
          throw new Error('Service setup contains its C++ delimiter');
        const drops = await readFile(new URL('./renderer/file-drops.js', import.meta.url), 'utf8');
        const abort = await readFile(new URL('./renderer/abort.js', import.meta.url), 'utf8');
        const fs = await readFile(new URL('./renderer/fs-setup.js', import.meta.url), 'utf8');
        const logs: FunCityLogEntry[] = [];
        const source = await runScriptOnceToText(
          '// Generated from the shared TypeScript service renderer.\n#pragma once\n\nstatic constexpr char kMuonAppSetupScript[] = R"MUON_SERVICE(\n{{code}}\nconst app = MuonServiceRenderer.createMuonAppApi(name => namespace["__"+name]());\nfor (const [name,value] of Object.entries(app)) if (isAllowed(name)) Object.defineProperty(namespace,name,{value,enumerable:true});\n)MUON_SERVICE";\n\nstatic constexpr char kMuonFileDropScript[] = R"MUON_SERVICE(\n{{drops}}\n)MUON_SERVICE";\n\nstatic constexpr char kMuonFsSetupScript[] = R"MUON_SERVICE(\n{{abort}}\n{{fs}}\n)MUON_SERVICE";\n\nstatic constexpr char kMuonActivationSetupScript[] = R"MUON_SERVICE(\n{{abort}}\n{{code}}\nMuonServiceRenderer.installMuonCefDocumentsApi(namespace, isAllowed, runAbortable, true);\n)MUON_SERVICE";\n\nstatic constexpr char kMuonDocumentsSetupScript[] = R"MUON_SERVICE(\n{{abort}}\n{{code}}\nMuonServiceRenderer.installMuonCefDocumentsApi(namespace, isAllowed, runAbortable);\n)MUON_SERVICE";\n\nstatic constexpr char kMuonServiceSetupScript[] = R"MUON_SERVICE(\n{{code}}\nMuonServiceRenderer.installMuonCefServicesApi(namespace, isAllowed);\n)MUON_SERVICE";\n\nstatic constexpr char kMuonSqliteSetupScript[] = R"MUON_SERVICE(\n{{code}}\nMuonServiceRenderer.installMuonCefSqliteApi(namespace, isAllowed);\n)MUON_SERVICE";\n\nstatic constexpr char kMuonLauncherSetupScript[] = R"MUON_SERVICE(\n{{code}}\nMuonServiceRenderer.installMuonCefLauncherApi(namespace, isAllowed);\n)MUON_SERVICE";\n',
          {
            sourceId: 'muon_service_renderer_generated.h',
            variables: new Map([['code', code], ['fs', fs], ['abort', abort], ['drops', drops]]),
            logs,
          }
        );
        if (source === undefined || logs.some((log) => log.type === 'error'))
          throw new Error(
            `Cannot render service setup: ${JSON.stringify(logs)}`
          );
        this.emitFile({
          type: 'asset',
          fileName: 'muon_service_renderer_generated.h',
          source,
        });
      },
    },
  ],
  publicDir: false,
  build: {
    ...muonServiceRendererBuildOptions,
    rolldownOptions: {
      // Required formatting and type checking dominate this small bundle.
      // prettier-max reports their timings; retain output correctness checks.
      checks: { bundlerTimings: false },
    },
    emptyOutDir: true,
    outDir: '.build/service-renderer',
  },
});

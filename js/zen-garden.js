// Puente ligero de compatibilidad hacia el Vivero Acuatico 3D de Ana (garden3d.js)
// Mantiene compatibilidad con los imports diferidos de sanctuary.js y listeners existentes.
// See: docs/decisions/0013-vivero-3d-ana.md

import { createGarden3DController } from './garden3d.js?v=20261207-1';

export function createZenGardenController(callbacks = {}) {
  const garden = createGarden3DController({
    onDialogue: callbacks.onDialogue,
    onExitGarden: callbacks.onExitZen || callbacks.onExitGarden,
  });

  return {
    mount: (container) => garden.mount(container),
    update: (dt) => garden.update(dt),
    dispose: () => garden.dispose(),
    handleEscape: () => garden.handleEscape(),
    capture: () => garden.capture(),
    setTimeOfDay: (mode) => garden.setTimeOfDay(mode),
    selectTool: (toolId) => garden.selectTool(toolId),
    selectRecord: (recordId) => garden.selectRecord(recordId),
    toggleAudio: () => garden.toggleAudio(),
    openVinylModal: () => garden.openVinylModal(),
    closeVinylModal: () => garden.closeVinylModal(),
    openNoteModal: () => garden.openNoteModal(),
    closeNoteModal: () => garden.closeNoteModal(),
    inspectFocused: () => garden.inspectFocused(),
    isMounted: () => garden.isMounted(),
  };
}

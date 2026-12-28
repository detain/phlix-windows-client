/**
 * Brazilian Portuguese windows-own nav catalog — labels the ui message seam
 * cannot reach (client-supplied `MenuItem.label`s handed to createPhlixApp).
 *
 * Reached by every 'pt*' tag (region rule in normalizeLocaleTag) — the estate's
 * single Portuguese catalog.
 *
 * Terminology mirrors the vendored pt_BR ui bundle where an equivalent exists:
 * shell.browse 'Navegar', shell.explore 'Explorar', shell.watchHistory
 * 'Histórico de reprodução', shell.settings 'Configurações', music.nav
 * 'Música'; search root follows common.searchPlaceholder 'Pesquisar…'.
 * Note es 'Explorar' ≠ pt_BR 'Explorar' collide only on the verb root — both
 * differ from their English counterparts, so no allow-list entry is needed.
 *
 * Register census (S-windows-21 / phlix-windows-023): every body that
 * addresses the user keeps the declared "você" register — no informal tu/tua
 * forms. Brand posture (phlix-windows-022): 'Phlix for Windows' travels
 * verbatim through every boot/consent string — no localized 'for' connector.
 * Pinned by the windows-own census in tests/unit/rendererI18n.test.ts.
 *
 * @copyright 2026 Joe Huss <detain@interserver.net>
 * @license   MIT
 */
import type { WindowOwnCatalog } from './index';

export const WIN_PT_BR = {
  nav: {
    myServers: 'Meus servidores',
    federation: 'Federação',
    shares: 'Compartilhados',
    sharedWithMe: 'Compartilhados comigo',
    inviteLinks: 'Links de convite',
    history: 'Histórico de reprodução',
    explore: 'Explorar',
    recommendations: 'Para você',
    syncPlay: 'SyncPlay',
    admin: 'Administração',
    browse: 'Navegar',
    music: 'Música',
    books: 'Livros',
    audiobooks: 'Audiolivros',
    photos: 'Fotos',
    search: 'Pesquisar',
    settings: 'Configurações'
  },
  boot: {
    incompatibleTitle: 'Servidor Phlix antigo demais',
    incompatibleIntro: 'Este servidor Phlix é antigo demais para esta versão do Phlix for Windows.',
    reportedVersion: 'O servidor informa a versão: {version}',
    requiredVersion: 'Phlix for Windows exige no mínimo: {version}',
    unknownVersion: 'desconhecida',
    incompatibleAction: 'Peça ao proprietário do servidor para atualizar o Phlix Media Server e clique em "Tentar novamente" — a verificação é refeita na hora, sem reiniciar.',
    incompatibleRetry: 'Tentar novamente'
,
    incompatibleChange: 'Usar um servidor diferente',
    failTitle: 'O Phlix não pôde iniciar',
    failMessage: 'O aplicativo não conseguiu carregar o que é necessário para abrir. O armazenamento seguro pode estar indisponível ou a instalação danificada. Tentar novamente geralmente resolve; caso contrário, reinstale o Phlix for Windows.',
    failRetry: 'Tentar novamente',
    checking: 'Verificando…',
    checkingServer: 'Verificando o servidor…',
    // S-win-022 (windows-026): the plaintext-custody disclosure bar + its
    // Dismiss control, handed to mountPlaintextCustodyNotice by boot().
    custodyNotice: 'O armazenamento de credenciais do sistema está indisponível — as sessões salvas ficam armazenadas sem criptografia neste computador.',
    // S-win-028 (windows-069): seal-REFUSAL disclosure — see en.ts law note.
    sealRefusalNotice: 'A sessão não pôde ser salva com segurança neste computador — ela não sobreviverá a uma reinicialização.',
    // S-win-027 (windows-036): divulgação de texto em claro em trânsito — ver a nota legal em en.ts.
    cleartextNotice: 'Este servidor é acessado por uma conexão não criptografada — os tokens de login e as mídias trafegam em texto claro',
    custodyDismiss: 'Descartar',
    // S-win-043 (windows-075): GPU escape-hatch dialog labels (see en.ts).
    gpuHatchTitle: 'Aceleração de hardware',
    gpuHatchToggle: 'Desative a aceleração de hardware — entrará em vigor na próxima vez que o Phlix iniciar',
    gpuHatchClose: 'Fechar'
  },
  // M-WINDOWS-11: player-overlay labels (see en.ts law note; values are
  // this locale's translations of the shipped literals).
  deeplink: {
    hubOnlyTitle: 'Este link pertence a um Phlix Hub',
    inviteBody: 'Links de convite vêm de um Phlix Hub. Esta janela está conectada diretamente ao seu servidor — abra o link no navegador onde você o recebeu.',
    serverBody: 'Links de servidor pertencem a um Phlix Hub. Esta janela está conectada diretamente ao seu servidor, então não há nada para abrir aqui.'
  },
  overlay: {
    sleepTimer: 'Temporizador de sono',
    cancelSleepTimer: 'Cancelar temporizador de sono',
    expiredNotice: 'Temporizador de sono expirou — reprodução interrompida',
    menuHeading: 'Temporizador de sono',
    cancelMenuItem: 'Cancelar temporizador',
    presetMinutes: '{value} min',
    presetHour: '{value} h',
    presetHours: '{value} h',
    enterPip: 'Ativar picture-in-picture',
    exitPip: 'Sair do picture-in-picture',
    titlePip: 'Picture-in-picture',
    titlePipExit: 'Sair do PiP',
    pipFailed: 'Não foi possível iniciar o picture-in-picture'
  }
} satisfies WindowOwnCatalog;

# WODly — Treino sem perder a conta

Timer de CrossFit, diário de treino, biblioteca de benchmarks, PRs com tabela de porcentagens e calculadora de anilhas.
**Offline-first**, instalável como **PWA**, sem conta e sem backend — todos os dados ficam no dispositivo (`localStorage`).
Projeto pronto para ser embrulhado em app nativo com **Capacitor 7** (Android e iOS).

---

## O que está pronto e testado × o que depende de build nativo

| Parte | Situação |
| --- | --- |
| App web / PWA (React 19 + Vite 6 + TypeScript) | ✅ **Testado**: 81 testes unitários (Vitest) e E2E com Playwright (desktop 1366×900, mobile 390×844 touch e paisagem 844×390), incluindo service worker, manifest, ícones e reload **offline**. |
| Build de produção (`dist/`) | ✅ Gerado e validado com `npm run build` + `npm run preview`. |
| Projeto nativo Android (`android/`) com plugin `WorkoutNative` em Java | ⚠️ **Criado com `cap add android` e `cap sync`, mas não compilado aqui** (este ambiente não tem Android SDK/Android Studio). |
| Projeto nativo iOS (`ios/`) com plugin `WorkoutNative` em Swift | ⚠️ **Criado com `cap add ios` e `cap sync`, mas não compilado aqui** (sem macOS/Xcode/CocoaPods). |
| App para Apple Watch (`watchos/`) | ⚠️ **Rascunho experimental em SwiftUI + `project.yml` (XcodeGen), não compilado.** Não faz parte do build iOS atual. |
| Volume físico, sensor de proximidade e ducking de áudio nativos | ⚠️ Implementados no plugin nativo; só funcionam depois de gerar o APK/IPA. Na PWA web o app usa teclado/voz e o próprio Web Audio (sem ducking nativo). |

---

## Funcionalidades

### 1. Timer (tela cheia em `/#/treino`)
- **For Time** com time cap e alvo opcional de rounds (ex.: Fran = 3 rounds). Contagem crescente; ao bater o alvo encerra sozinho; se finalizar antes vira **DNF**.
- **AMRAP** com contagem regressiva e rounds manuais + **reps extras** no round final.
- **EMOM** com intervalo configurável (60 s, 90 s / E90, 120 s / E2OM) e rounds automáticos.
- **Tabata** (20 s trabalho / 10 s descanso, configurável, incluindo descanso final no total).
- **Números gigantes** em retrato e paisagem, com área de toque ampla **+1 round**.
- **Pausa** (botão ou tecla `P`) congela o relógio; toques são ignorados enquanto pausado.
- **Finalizar / resetar somente segurando 2 s** (com barra de progresso); na preparação o mesmo gesto cancela a contagem.
- **Bipes 3-2-1** via Web Audio API, sem pausar a música (ducking nativo no Android/iOS; na web toca em paralelo), com **contagem falada** opcional em pt-BR (Web Speech API) e vibração.
- **Wake Lock** para manter a tela acesa durante o treino (fallback nativo no app Capacitor).
- Controles alternativos nativos: botões de volume (Volume+ = +1 round, Volume− = pausa) e sensor de proximidade (+1 round) quando disponíveis.

### 2. Biblioteca de WODs e Fantasma
- **116 benchmarks** pré-carregados em `src/data/benchmarks.json`: The Girls (43), Heroes (48), Open (19), Carga Máxima / Força (5) e Outros (1), com filtro por categoria, tipo de pontuação e busca.
- Registro obrigatório com tag **RX / Scaled / Foundations** e notas; histórico por WOD com melhor marca.
- **Fantasma (Ghost Pacer)**: compara em tempo real com o melhor registro anterior do mesmo WOD (menor tempo no For Time; mais rounds + reps no AMRAP). Registros DNF não viram Fantasma. Funciona com benchmarks e também com treinos personalizados pelo nome.

### 3. Cargas (PRs, porcentagens e calculadora de anilhas)
- PRs de **1RM, 3RM e 5RM** para Snatch, Clean & Jerk, Back Squat, Front Squat, Deadlift, Strict Press, Push Press, Thruster e Bench Press.
- Tabela automática de **50% a 105%** (de 5 em 5), com destaque no 100%, melhor PR por repetição máxima e histórico com exclusão.
- Conversão instantânea **kg ↔ lb** (formulário de PR, exibição das cargas, tabela e calculadora).
- **Calculadora visual de anilhas** por lado: barras masculina (20 kg / 45 lb) e feminina (15 kg / 35 lb); jogos de anilhas em kg e lb; mostra total montado, diferença para o alvo, opção “Arredondar alvo” (o total montado nunca ultrapassa o alvo quando há alternativa) e lista de anilhas por lado.

### 4. Diário e ajustes
- Diário com busca por nome/notas, filtros por tag e formato, detalhe com splits, notas, marca e comparação contra o Fantasma.
- Home com resumo da semana, treino em destaque, último PR e treinos recentes.
- Ajustes: sons, contagem falada, vibração, unidade (kg/lb), barra padrão e jogo de anilhas; “Segure para apagar todos os dados” (2 s) restaura tudo.
- **Sem backend**: os dados são salvos apenas neste dispositivo (chave `forja:v1` no `localStorage`). Limpar os dados do navegador/app apaga o histórico.

---

## Rodar, testar e gerar a PWA

Requisitos: Node.js 20+ e npm.

```bash
npm install
npm run dev        # servidor de desenvolvimento em http://localhost:5173
npm test           # 81 testes unitários (Vitest)
npm run build      # gera dist/ (inclui service worker e manifest via vite-plugin-pwa)
npm run preview    # serve o build em http://localhost:4173
```

### E2E (opcional)

Com `npm run preview` rodando em `http://127.0.0.1:4173`:

```bash
npm run e2e        # node scripts/e2e-smoke.mjs
# E2E_URL=http://127.0.0.1:4173 E2E_SHOTS=/tmp/shots npm run e2e  (salva screenshots)
```

O script usa o Chromium do cache do Playwright (`PLAYWRIGHT_CHROMIUM_EXECUTABLE` pode apontar outro binário).
Cobre: PWA/SW offline, Fran (For Time com alvo e Fantasma em duas execuções), AMRAP com pausa e reps extras, Tabata, cancelamento na preparação do EMOM, PRs 1RM/3RM/5RM, tabela 50–105%, kg↔lb, calculadora de anilhas, diário com filtros e exclusão, ajustes persistidos, reset total e layout mobile retrato/paisagem sem overflow.

### Regenerar ícones (opcional)

```bash
npm run icons      # gera public/icons/*.png e apple-touch-icon.png
```

---

## Instalar como PWA (grátis)

Depois de publicado (ou localmente via `npm run preview` em `localhost`):

- **PC (Chrome/Edge)**: ícone de instalar na barra de endereço → “Instalar FORJA”.
- **Android (Chrome)**: menu ⋮ → “Instalar aplicativo” / “Adicionar à tela inicial”.
- **iPhone/iPad (Safari)**: Compartilhar → “Adicionar à Tela de Início”.

O app funciona offline após a primeira visita (service worker com precache de todos os assets).

## Hospedagem gratuita (sem backend)

Qualquer host estático grátis funciona; não há variáveis de ambiente nem banco de dados.

- **GitHub Pages**: publique o repositório no GitHub e ative *Settings → Pages → Source: GitHub Actions*. O workflow pronto em `.github/workflows/deploy-pages.yml` roda testes, build e publica `dist/`. (O `base: './'` do Vite já suporta subdiretório de projeto.)
- **Cloudflare Pages**: conecte o repositório; *Build command* `npm run build`; *Output directory* `dist`.
- **Netlify**: conecte o repositório; *Build command* `npm run build`; *Publish directory* `dist`.

## App nativo com Capacitor (Android / iOS)

O projeto já contém `capacitor.config.ts` (`appId: com.forja.app`), as pastas `android/` e `ios/` e o plugin local **`WorkoutNative`**.

```bash
npm run cap:sync       # build + copia dist/ para android/ e ios/
npx cap open android   # abre no Android Studio (precisa do Android SDK)
npx cap open ios       # abre no Xcode (precisa de macOS + CocoaPods)
```

O que o plugin `WorkoutNative` adiciona (código não compilado neste ambiente):

- **Manter tela acesa** (`FLAG_KEEP_SCREEN_ON` no Android; `isIdleTimerDisabled` no iOS).
- **Ducking de áudio**: pede foco transitório com `AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK` (Android) / sessão `.playback` com `.duckOthers` (iOS) durante cada bipe e devolve o foco em seguida, sem pausar a música.
- **Botões de volume**: Volume+ = +1 round, Volume− = pausa; o volume real é restaurado e o evento não altera o volume do aparelho.
- **Sensor de proximidade**: encostar no topo = +1 round.
- Android: `android/app/src/main/java/com/forja/app/WorkoutNativePlugin.java` e `MainActivity.java`.
- iOS: `ios/App/App/WorkoutNativePlugin.swift` e `MainViewController.swift` (registrado no bridge; `Main.storyboard` aponta para `MainViewController`). O `Info.plist` inclui `UIBackgroundModes: audio` para os bipes continuarem com a tela bloqueada; revise isso antes de publicar na App Store.
- Haptics usa `@capacitor/haptics` (já sincronizado nos dois projetos).

Observações:
- O código nativo foi escrito seguindo as APIs do Capacitor 7, mas **não foi compilado** aqui (sem Android SDK/Xcode). Se o Gradle/Xcode acusar algum ajuste de assinatura, ele estará isolado nesses dois arquivos por plataforma.
- No iOS, o KVO de `outputVolume` + `MPVolumeView` é a técnica usual para capturar botões de volume; o comportamento pode variar entre versões do iOS e não é garantido pela Apple.
- No Android, o Gradle precisa baixar dependências na primeira build; no iOS, rode `npx cap sync ios` em um Mac com CocoaPods antes de abrir o Xcode. Os ícones/splash nativos são os padrões do template Capacitor e podem ser trocados pelos ícones do app em `public/icons/`.

## Apple Watch (watchOS)

O relógio **não é compilado neste ambiente** (exige macOS, Xcode e o SDK do watchOS).
Foi deixado um rascunho experimental em `watchos/` (`FORJAWatch`, SwiftUI standalone, watchOS 10+) com `project.yml` para o [XcodeGen](https://github.com/yonaskolb/XcodeGen):

```bash
cd watchos && xcodegen generate && open FORJAWatch.xcodeproj
```

O rascunho oferece timer For Time/AMRAP com toque em +1 round, háptico, segurar 2 s para finalizar/descartar e contagem por timestamps. Ele **não sincroniza** com o app do iPhone e não foi compilado; é um ponto de partida para evoluir depois com WatchConnectivity e HealthKit no Xcode.

## Limitações reais

- **Música nunca pausa**: na PWA web o bipe toca em paralelo à música, sem ducking nativo (alguns navegadores móveis reduzem o volume sozinhos). O ducking garantido depende do app nativo.
- **Tela bloqueada / app em segundo plano**: na PWA o timer continua correto ao reabrir (baseado em timestamps absolutos), mas os bipes podem não tocar com a tela bloqueada; no app nativo, o `UIBackgroundModes: audio` do iOS e o WebView do Android melhoram isso, porém fabricantes de Android podem suspender o WebView em segundo plano — mantenha a tela acesa durante o treino (o app já pede Wake Lock).
- **Volume físico e proximidade**: só existem no app nativo; na web use a área de toque, teclado (Espaço/Enter/→ = +1 round, `P` = pausa) ou a contagem falada.
- **Voz**: Web Speech API varia por navegador (funciona melhor no Chrome/Edge e em WebViews; no iOS depende de disponibilidade de vozes pt-BR).
- **Dados**: ficam só neste dispositivo e neste navegador/app; não há sincronização entre aparelhos nem backup automático.

## Estrutura

```text
src/
  lib/          timerEngine, ghost, plates, format, stats, audio, voice, native, useWakeLock
  data/         benchmarks.json (116 WODs), lifts.ts
  store/        useAppStore (zustand + persist forja:v1), useUiStore
  components/   ui (Segmented, Sheet, HoldButton, Toggle...), PlateBarbell, SettingsSheet, AppShell
  screens/      Home, TimerSetup, Workout, WorkoutSummary, Wods, WodDetail, Cargas, Diary, DiaryDetail
  styles/       base, layout, screens, workout
scripts/        generate-icons.mjs, e2e-smoke.mjs
public/         ícones PWA, favicon.svg
android/        projeto Capacitor Android + WorkoutNativePlugin.java
ios/            projeto Capacitor iOS + WorkoutNativePlugin.swift
watchos/        rascunho experimental watchOS (não compilado)
```

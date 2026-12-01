#!/usr/bin/env bash
# =============================================================================
# dev-sync.sh — sincroniza o checkout local de DEV com origin/develop e
# reinicia o servidor Vite na porta 8080.
#
# Uso:
#   npm run dev:sync                      # executa de verdade
#   DRY_RUN=1 bash scripts/dev-sync.sh    # só imprime os passos (não altera nada)
#
# Escopo: APENAS ambiente de desenvolvimento local (Supabase Cloud, dev).
# Nunca toca produção (VPS) nem a branch main.
#
# Garantias:
#   - Não descarta nenhuma alteração local: se houver mudanças não commitadas
#     em arquivos de código, para com mensagem clara e não faz nada.
#   - Não usa pkill amplo: encerra só o(s) PID(s) escutando na porta 8080 cujo
#     comando seja o Vite. Outro processo nessa porta faz o script parar.
#   - Para em qualquer erro (set -euo pipefail).
# =============================================================================
set -euo pipefail

PORTA=8080
URL="http://localhost:${PORTA}/"
LOG="${HOME}/imob365-vite-${PORTA}.log"
DRY_RUN="${DRY_RUN:-0}"

# Caminhos que NÃO contam como alteração "de código" no teste de árvore suja:
#   - supabase/.temp/cli-latest (artefato gerado pela CLI do Supabase)
#   - qualquer arquivo .env (.env, .env.local, .env.example...)
IGNORAR_RE='^supabase/\.temp/cli-latest$|(^|/)\.env([.].*)?$'

# Executa um comando, ou só o imprime quando DRY_RUN=1.
executar() {
  if [[ "$DRY_RUN" == "1" ]]; then
    echo "  [dry-run] $*"
  else
    "$@"
  fi
}

passo() {
  echo
  echo "==> $*"
}

# --- Ir para a raiz do repositório (o script usa caminhos relativos) ---------
RAIZ="$(git rev-parse --show-toplevel)"
cd "$RAIZ"

if [[ "$DRY_RUN" == "1" ]]; then
  echo "MODO SECO (DRY_RUN=1): nenhum comando que altera estado será executado."
fi

# --- a. Atualizar referências remotas ---------------------------------------
passo "a. git fetch origin"
executar git fetch origin

# --- b. Verificar alterações locais não commitadas em código -----------------
passo "b. Verificando alterações locais não commitadas"
ALTERADOS="$(git diff --name-only HEAD | grep -Ev "$IGNORAR_RE" || true)"
if [[ -n "$ALTERADOS" ]]; then
  echo "ERRO: há alterações locais não commitadas em arquivos de código:" >&2
  echo "$ALTERADOS" | sed 's/^/   - /' >&2
  echo "" >&2
  echo "Nada foi descartado. Faça commit (ou guarde em uma branch) e rode de novo." >&2
  exit 1
fi
echo "  Árvore limpa em arquivos de código."

# --- c. Mover o checkout para origin/develop (detached) ----------------------
passo "c. git checkout --detach origin/develop"
executar git checkout --detach origin/develop

# --- d. Encerrar somente o Vite que está na porta 8080 ----------------------
passo "d. Encerrando o Vite na porta ${PORTA} (se houver)"
# -sTCP:LISTEN: só quem escuta na porta (não clientes conectados, ex. navegador).
PIDS_PORTA="$(lsof -ti "tcp:${PORTA}" -sTCP:LISTEN 2>/dev/null || true)"
if [[ -z "$PIDS_PORTA" ]]; then
  echo "  Nenhum processo escutando na porta ${PORTA}. Apenas iniciando."
else
  for pid in $PIDS_PORTA; do
    cmd="$(ps -o command= -p "$pid" 2>/dev/null || true)"
    # Segurança: só mata se o comando for mesmo o Vite.
    if [[ "$cmd" != *vite* ]]; then
      echo "ERRO: o processo ${pid} escuta na porta ${PORTA} mas não parece ser o Vite:" >&2
      echo "      ${cmd}" >&2
      echo "Nada foi encerrado. Libere a porta manualmente e rode de novo." >&2
      exit 1
    fi
    echo "  Vite encontrado (PID ${pid}): ${cmd}"
    executar kill -TERM "$pid"
  done

  if [[ "$DRY_RUN" != "1" ]]; then
    # Espera até 10s a porta ser liberada.
    for _ in $(seq 1 20); do
      if [[ -z "$(lsof -ti "tcp:${PORTA}" -sTCP:LISTEN 2>/dev/null || true)" ]]; then
        break
      fi
      sleep 0.5
    done
    if [[ -n "$(lsof -ti "tcp:${PORTA}" -sTCP:LISTEN 2>/dev/null || true)" ]]; then
      echo "ERRO: a porta ${PORTA} continua ocupada após SIGTERM." >&2
      exit 1
    fi
  fi
fi

# --- e. Limpar o cache de dependências do Vite -------------------------------
passo "e. Removendo node_modules/.vite"
executar rm -rf node_modules/.vite

# --- f. Subir o Vite em segundo plano e aguardar HTTP 200 --------------------
passo "f. Iniciando npm run dev na porta ${PORTA} (log: ${LOG})"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  [dry-run] nohup npm run dev -- --port ${PORTA} --strictPort > ${LOG} 2>&1 &"
  echo "  [dry-run] aguardaria HTTP 200 em ${URL} por até 60s"
else
  nohup npm run dev -- --port "$PORTA" --strictPort >"$LOG" 2>&1 </dev/null &
  PID_DEV=$!
  echo "  PID do npm: ${PID_DEV}. Aguardando ${URL} responder 200 (até 60s)..."

  PRAZO=$((SECONDS + 60))
  CODIGO=000
  while (( SECONDS < PRAZO )); do
    CODIGO="$(curl -s -o /dev/null -w '%{http_code}' --max-time 3 "$URL" || true)"
    if [[ "$CODIGO" == "200" ]]; then
      break
    fi
    if ! kill -0 "$PID_DEV" 2>/dev/null; then
      echo "ERRO: o npm run dev encerrou antes de responder. Últimas linhas do log:" >&2
      tail -n 30 "$LOG" >&2
      exit 1
    fi
    sleep 1
  done

  if [[ "$CODIGO" != "200" ]]; then
    echo "ERRO: ${URL} não respondeu 200 em 60s (último código: ${CODIGO}). Últimas linhas do log:" >&2
    tail -n 30 "$LOG" >&2
    exit 1
  fi
  echo "  Servidor respondendo HTTP 200."
fi

# --- g. Resumo ----------------------------------------------------------------
passo "g. Resultado"
if [[ "$DRY_RUN" == "1" ]]; then
  echo "  Commit alvo (origin/develop): $(git rev-parse --short origin/develop 2>/dev/null || echo '?')"
else
  echo "  Commit atual: $(git rev-parse --short HEAD) — $(git log -1 --format=%s HEAD)"
fi
echo "  Recarregue a página com Cmd+Shift+R: ${URL}"

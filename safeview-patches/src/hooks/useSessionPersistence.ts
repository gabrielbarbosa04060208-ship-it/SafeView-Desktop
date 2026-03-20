// SafeView 4.0 - v49 | Feito por Gabriel Madureira em 14/03/2026
// useSessionPersistence.ts — versão local (sem Supabase)
import { useRef, useCallback } from 'react';
import { localApi } from '@/integrations/supabase/client-local';
import type { FatigueData } from './useFaceLandmarker';

export function useSessionPersistence() {
  const sessionIdRef            = useRef<string | null>(null);
  const startTimeRef            = useRef<number>(0);
  const isStartingRef           = useRef(false); // guard contra duplo clique
  const shouldCancelRef         = useRef(false); // sinaliza "Parar" durante create() em voo
  const peakFatigueRef          = useRef(0);
  const runningSumRef           = useRef(0);   // soma acumulada para média progressiva
  const sampleCountRef          = useRef(0);   // contador de amostras (sem guardar cada valor)
  const alertCountRef           = useRef(0);
  const eyeClosureCountRef      = useRef(0);
  const yawnCountRef            = useRef(0);
  const prevEyesClosedRef       = useRef(false);
  const prevMouthOpenRef        = useRef(false);
  const isEndingRef             = useRef(false); // guard contra dupla chamada a endSession()

  const startSession = useCallback(async () => {
    // Evita race condition por duplo clique: se já está iniciando, ignora
    if (isStartingRef.current) return;
    isStartingRef.current = true;
    shouldCancelRef.current = false;

    // Zera tudo
    peakFatigueRef.current    = 0;
    runningSumRef.current     = 0;
    sampleCountRef.current    = 0;
    alertCountRef.current     = 0;
    eyeClosureCountRef.current = 0;
    yawnCountRef.current      = 0;
    prevEyesClosedRef.current = false;
    prevMouthOpenRef.current  = false;
    startTimeRef.current      = Date.now();

    try {
      // Cria sessão inicial no banco local com zeros
      const session = await localApi.sessions.create({
        duracao_segundos:       0,
        media_fadiga:           0,
        pico_fadiga:            0,
        total_alertas:          0,
        eventos_olhos_fechados: 0,
        eventos_bocejos:        0,
      });

      // Verifica se o usuário clicou Parar enquanto o create() estava em voo.
      // Sem esta verificação, a sessão ficaria no banco com zeros para sempre.
      if (shouldCancelRef.current) {
        localApi.sessions.delete(session.id).catch(() => {});
        return;
      }

      sessionIdRef.current = session.id;
    } catch (err) {
      console.error('Falha ao criar sessão:', err);
    } finally {
      isStartingRef.current = false;
    }
  }, []);

  const updateMetrics = useCallback((fatigueData: FatigueData) => {
    if (!sessionIdRef.current) return;

    if (fatigueData.fatigueIndex > peakFatigueRef.current) {
      peakFatigueRef.current = fatigueData.fatigueIndex;
    }
    // Média progressiva: guarda só soma + contador, não cada amostra individual.
    // Evita que o array cresça ilimitadamente em sessões longas (30fps × 8h = 864k entradas).
    runningSumRef.current += fatigueData.fatigueIndex;
    sampleCountRef.current++;

    if (fatigueData.isEyesClosed && !prevEyesClosedRef.current) eyeClosureCountRef.current++;
    prevEyesClosedRef.current = fatigueData.isEyesClosed;

    if (fatigueData.isMouthOpen && !prevMouthOpenRef.current) yawnCountRef.current++;
    prevMouthOpenRef.current = fatigueData.isMouthOpen;
  }, []);

  const recordAlert = useCallback(() => {
    alertCountRef.current++;
  }, []);

  const endSession = useCallback(async () => {
    // Guard contra dupla chamada (ex: botão Parar + desmontagem simultânea)
    if (isEndingRef.current) return;
    isEndingRef.current = true;

    // Se startSession ainda está em voo (create pendente), marca para cancelar
    // em vez de tentar finalizar uma sessão que ainda não tem ID.
    // CRÍTICO: isEndingRef deve ser resetado aqui (finally nunca é alcançado
    // neste caminho de saída antecipado). Sem este reset, qualquer sessão
    // futura nunca poderia ser encerrada — isEndingRef ficaria travado em true.
    if (isStartingRef.current) {
      shouldCancelRef.current = true;
      isEndingRef.current = false; // libera o guard para sessões futuras
      return;
    }

    if (!sessionIdRef.current) return;

    const durationSeconds = Math.round((Date.now() - startTimeRef.current) / 1000);
    const avgFatigue = sampleCountRef.current > 0
      ? runningSumRef.current / sampleCountRef.current
      : 0;

    try {
      // Atualiza sessão com dados finais — o Dashboard recebe via WebSocket em tempo real
      await localApi.sessions.update(sessionIdRef.current, {
        duracao_segundos:       durationSeconds,
        pico_fadiga:            peakFatigueRef.current,
        media_fadiga:           Math.round(avgFatigue * 100) / 100,
        total_alertas:          alertCountRef.current,
        eventos_olhos_fechados: eyeClosureCountRef.current,
        eventos_bocejos:        yawnCountRef.current,
      });
      // Só anula o ID após confirmação de gravação bem-sucedida.
      // Se ficar aqui (update falhou), a próxima chamada a endSession pode tentar de novo.
      sessionIdRef.current = null;
    } catch (err) {
      console.error('Falha ao finalizar sessão — dados preservados para retry:', err);
      // sessionIdRef.current permanece com o ID: o chamador pode tentar endSession novamente
    } finally {
      isEndingRef.current = false; // libera o guard para permitir retry após falha
    }
  }, []);

  return { startSession, updateMetrics, recordAlert, endSession };
}

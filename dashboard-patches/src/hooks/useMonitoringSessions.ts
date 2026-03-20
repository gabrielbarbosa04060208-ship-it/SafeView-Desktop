// SafeView 4.0 - v49 | Feito por Gabriel Madureira em 14/03/2026
// useMonitoringSessions.ts — versão local com reconexão WebSocket
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { localApi } from "@/integrations/supabase/client-local";
import type { MonitoringSession } from "@/components/dashboard/SessionsTable";

export function useMonitoringSessions() {
  const queryClient = useQueryClient();
  const wsRef       = useRef<WebSocket | null>(null);
  const retryRef    = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function connect() {
      // Cancela retry anterior se houver
      if (retryRef.current) clearTimeout(retryRef.current);

      const ws = localApi.realtime.connect((event) => {
        if (
          event.type === 'SESSION_CREATED' ||
          event.type === 'SESSION_UPDATED' ||
          event.type === 'SESSION_DELETED'
        ) {
          queryClient.invalidateQueries({ queryKey: ["sessoes_de_monitoramento"] });
        }
      });

      ws.onclose = () => {
        console.warn('[WS] Conexão encerrada, reconectando em 3s...');
        retryRef.current = setTimeout(connect, 3000);
      };

      wsRef.current = ws;
    }

    connect();

    return () => {
      if (retryRef.current) clearTimeout(retryRef.current);
      if (wsRef.current) {
        wsRef.current.onclose = null; // evita reconexão ao desmontar
        wsRef.current.close();
      }
    };
  }, [queryClient]);

  return useQuery<MonitoringSession[]>({
    queryKey: ["sessoes_de_monitoramento"],
    queryFn: async () => {
      const { data } = await localApi.sessions.list(200, 0);
      return data.map((s) => ({
        id:                     s.id,
        created_at:             s.created_at,
        duracao_segundos:       s.duracao_segundos,
        pico_fadiga:            s.pico_fadiga,
        media_fadiga:           s.media_fadiga,
        total_alertas:          s.total_alertas,
        eventos_olhos_fechados: s.eventos_olhos_fechados,
        eventos_bocejos:        s.eventos_bocejos,
        // Campos de texto: necessários para que a IA saiba nome do funcionário,
        // local e trabalho realizado ao responder perguntas no chat
        nome_funcionario:       s.nome_funcionario,
        local_trabalho:         s.local_trabalho,
        trabalho_realizado:     s.trabalho_realizado,
        informacoes_adicionais: s.informacoes_adicionais,
      })) as MonitoringSession[];
    },
    staleTime: 10_000,
  });
}

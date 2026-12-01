export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5";
  };
  graphql_public: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      graphql: {
        Args: {
          extensions?: Json;
          operationName?: string;
          query?: string;
          variables?: Json;
        };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      aceites_termos: {
        Row: {
          aceito_em: string;
          hash: string | null;
          id: string;
          imovel_id: string | null;
          ip: unknown;
          termo_versao_id: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          aceito_em?: string;
          hash?: string | null;
          id?: string;
          imovel_id?: string | null;
          ip?: unknown;
          termo_versao_id: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          aceito_em?: string;
          hash?: string | null;
          id?: string;
          imovel_id?: string | null;
          ip?: unknown;
          termo_versao_id?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "aceites_termos_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "aceites_termos_termo_versao_id_fkey";
            columns: ["termo_versao_id"];
            isOneToOne: false;
            referencedRelation: "termos_versoes";
            referencedColumns: ["id"];
          },
        ];
      };
      ai_knowledge_base: {
        Row: {
          ativo: boolean;
          busca: unknown;
          categoria: string;
          conteudo: string;
          created_at: string;
          id: string;
          perguntas: string[];
          titulo: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          busca?: unknown;
          categoria?: string;
          conteudo: string;
          created_at?: string;
          id?: string;
          perguntas?: string[];
          titulo: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          busca?: unknown;
          categoria?: string;
          conteudo?: string;
          created_at?: string;
          id?: string;
          perguntas?: string[];
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      assinaturas: {
        Row: {
          created_at: string;
          data_cancelamento: string | null;
          data_inicio: string;
          data_renovacao: string;
          id: string;
          metodo_pagamento: string | null;
          plan_id: string;
          status: Database["public"]["Enums"]["subscription_status"];
          tenant_id: string;
          updated_at: string;
          valor_pago: number | null;
        };
        Insert: {
          created_at?: string;
          data_cancelamento?: string | null;
          data_inicio?: string;
          data_renovacao: string;
          id?: string;
          metodo_pagamento?: string | null;
          plan_id: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          tenant_id: string;
          updated_at?: string;
          valor_pago?: number | null;
        };
        Update: {
          created_at?: string;
          data_cancelamento?: string | null;
          data_inicio?: string;
          data_renovacao?: string;
          id?: string;
          metodo_pagamento?: string | null;
          plan_id?: string;
          status?: Database["public"]["Enums"]["subscription_status"];
          tenant_id?: string;
          updated_at?: string;
          valor_pago?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "assinaturas_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "assinaturas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      audit_log: {
        Row: {
          action: string;
          created_at: string;
          entity: string | null;
          entity_id: string | null;
          id: string;
          ip: string | null;
          ip_address: unknown;
          metadata: Json;
          new_value: Json | null;
          old_value: Json | null;
          resource: string | null;
          resource_id: string | null;
          tenant_id: string | null;
          user_agent: string | null;
          user_id: string | null;
        };
        Insert: {
          action: string;
          created_at?: string;
          entity?: string | null;
          entity_id?: string | null;
          id?: string;
          ip?: string | null;
          ip_address?: unknown;
          metadata?: Json;
          new_value?: Json | null;
          old_value?: Json | null;
          resource?: string | null;
          resource_id?: string | null;
          tenant_id?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Update: {
          action?: string;
          created_at?: string;
          entity?: string | null;
          entity_id?: string | null;
          id?: string;
          ip?: string | null;
          ip_address?: unknown;
          metadata?: Json;
          new_value?: Json | null;
          old_value?: Json | null;
          resource?: string | null;
          resource_id?: string | null;
          tenant_id?: string | null;
          user_agent?: string | null;
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "audit_log_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      blog_posts: {
        Row: {
          autor_id: string | null;
          autor_nome: string | null;
          categoria: string | null;
          categorias: string[] | null;
          conteudo: string;
          conteudo_html: string | null;
          conteudo_mdx: string | null;
          created_at: string;
          excerpt: string | null;
          id: string;
          imagem_capa_url: string | null;
          imagem_url: string | null;
          publicado_em: string | null;
          published_at: string | null;
          resumo: string | null;
          seo_description: string | null;
          seo_keywords: string | null;
          seo_title: string | null;
          seo_titulo: string | null;
          slug: string;
          status: string;
          tags: string[] | null;
          tenant_id: string | null;
          titulo: string;
          updated_at: string;
          visualizacoes: number;
          wp_id: number | null;
        };
        Insert: {
          autor_id?: string | null;
          autor_nome?: string | null;
          categoria?: string | null;
          categorias?: string[] | null;
          conteudo?: string;
          conteudo_html?: string | null;
          conteudo_mdx?: string | null;
          created_at?: string;
          excerpt?: string | null;
          id?: string;
          imagem_capa_url?: string | null;
          imagem_url?: string | null;
          publicado_em?: string | null;
          published_at?: string | null;
          resumo?: string | null;
          seo_description?: string | null;
          seo_keywords?: string | null;
          seo_title?: string | null;
          seo_titulo?: string | null;
          slug: string;
          status?: string;
          tags?: string[] | null;
          tenant_id?: string | null;
          titulo: string;
          updated_at?: string;
          visualizacoes?: number;
          wp_id?: number | null;
        };
        Update: {
          autor_id?: string | null;
          autor_nome?: string | null;
          categoria?: string | null;
          categorias?: string[] | null;
          conteudo?: string;
          conteudo_html?: string | null;
          conteudo_mdx?: string | null;
          created_at?: string;
          excerpt?: string | null;
          id?: string;
          imagem_capa_url?: string | null;
          imagem_url?: string | null;
          publicado_em?: string | null;
          published_at?: string | null;
          resumo?: string | null;
          seo_description?: string | null;
          seo_keywords?: string | null;
          seo_title?: string | null;
          seo_titulo?: string | null;
          slug?: string;
          status?: string;
          tags?: string[] | null;
          tenant_id?: string | null;
          titulo?: string;
          updated_at?: string;
          visualizacoes?: number;
          wp_id?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "blog_posts_autor_id_fkey";
            columns: ["autor_id"];
            isOneToOne: false;
            referencedRelation: "profiles";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "blog_posts_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      buscas_salvas: {
        Row: {
          alerta_email: boolean;
          created_at: string;
          filtros: Json;
          id: string;
          nome: string;
          ultimo_envio: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          alerta_email?: boolean;
          created_at?: string;
          filtros?: Json;
          id?: string;
          nome: string;
          ultimo_envio?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          alerta_email?: boolean;
          created_at?: string;
          filtros?: Json;
          id?: string;
          nome?: string;
          ultimo_envio?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      captacao_configs: {
        Row: {
          ativo: boolean;
          bairro: string | null;
          cidade: string;
          created_at: string;
          created_by: string | null;
          finalidade: string;
          id: string;
          intervalo_horas: number;
          nome: string;
          preco_max: number | null;
          preco_min: number | null;
          tenant_id: string;
          tipo: string;
          uf: string;
          ultima_execucao: string | null;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          bairro?: string | null;
          cidade: string;
          created_at?: string;
          created_by?: string | null;
          finalidade?: string;
          id?: string;
          intervalo_horas?: number;
          nome: string;
          preco_max?: number | null;
          preco_min?: number | null;
          tenant_id: string;
          tipo?: string;
          uf: string;
          ultima_execucao?: string | null;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          bairro?: string | null;
          cidade?: string;
          created_at?: string;
          created_by?: string | null;
          finalidade?: string;
          id?: string;
          intervalo_horas?: number;
          nome?: string;
          preco_max?: number | null;
          preco_min?: number | null;
          tenant_id?: string;
          tipo?: string;
          uf?: string;
          ultima_execucao?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "captacao_configs_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      captacao_listings: {
        Row: {
          config_id: string | null;
          dados_brutos: Json;
          external_id: string;
          fonte: string;
          id: string;
          indisponivel_desde: string | null;
          lead_id: string | null;
          primeira_vez_visto_em: string;
          tenant_id: string;
          ultima_vez_visto_em: string;
          url: string;
        };
        Insert: {
          config_id?: string | null;
          dados_brutos?: Json;
          external_id: string;
          fonte?: string;
          id?: string;
          indisponivel_desde?: string | null;
          lead_id?: string | null;
          primeira_vez_visto_em?: string;
          tenant_id: string;
          ultima_vez_visto_em?: string;
          url: string;
        };
        Update: {
          config_id?: string | null;
          dados_brutos?: Json;
          external_id?: string;
          fonte?: string;
          id?: string;
          indisponivel_desde?: string | null;
          lead_id?: string | null;
          primeira_vez_visto_em?: string;
          tenant_id?: string;
          ultima_vez_visto_em?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "captacao_listings_config_id_fkey";
            columns: ["config_id"];
            isOneToOne: false;
            referencedRelation: "captacao_configs";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "captacao_listings_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "captacao_listings_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      cartorio_registros: {
        Row: {
          arquivo_url: string | null;
          cartorio_nome: string | null;
          cidade: string | null;
          contrato_id: string | null;
          created_at: string;
          created_by: string | null;
          custas: number | null;
          data_protocolo: string | null;
          data_registro: string | null;
          id: string;
          imovel_id: string | null;
          observacoes: string | null;
          protocolo: string | null;
          status: string;
          tenant_id: string;
          tipo: string;
          uf: string | null;
          updated_at: string;
        };
        Insert: {
          arquivo_url?: string | null;
          cartorio_nome?: string | null;
          cidade?: string | null;
          contrato_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custas?: number | null;
          data_protocolo?: string | null;
          data_registro?: string | null;
          id?: string;
          imovel_id?: string | null;
          observacoes?: string | null;
          protocolo?: string | null;
          status?: string;
          tenant_id: string;
          tipo: string;
          uf?: string | null;
          updated_at?: string;
        };
        Update: {
          arquivo_url?: string | null;
          cartorio_nome?: string | null;
          cidade?: string | null;
          contrato_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custas?: number | null;
          data_protocolo?: string | null;
          data_registro?: string | null;
          id?: string;
          imovel_id?: string | null;
          observacoes?: string | null;
          protocolo?: string | null;
          status?: string;
          tenant_id?: string;
          tipo?: string;
          uf?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cartorio_registros_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cartorio_registros_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cartorio_registros_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      centros_custo: {
        Row: {
          ativo: boolean;
          codigo: string;
          created_at: string;
          id: string;
          nome: string;
          tenant_id: string;
        };
        Insert: {
          ativo?: boolean;
          codigo: string;
          created_at?: string;
          id?: string;
          nome: string;
          tenant_id: string;
        };
        Update: {
          ativo?: boolean;
          codigo?: string;
          created_at?: string;
          id?: string;
          nome?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "centros_custo_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      chamado_mensagens: {
        Row: {
          anexos: Json;
          autor_tipo: string;
          autor_user_id: string | null;
          canal: Database["public"]["Enums"]["chamado_canal"];
          chamado_id: string;
          conteudo: string;
          created_at: string;
          id: string;
          interno: boolean;
          read_at: string | null;
          whatsapp_message_id: string | null;
        };
        Insert: {
          anexos?: Json;
          autor_tipo: string;
          autor_user_id?: string | null;
          canal?: Database["public"]["Enums"]["chamado_canal"];
          chamado_id: string;
          conteudo: string;
          created_at?: string;
          id?: string;
          interno?: boolean;
          read_at?: string | null;
          whatsapp_message_id?: string | null;
        };
        Update: {
          anexos?: Json;
          autor_tipo?: string;
          autor_user_id?: string | null;
          canal?: Database["public"]["Enums"]["chamado_canal"];
          chamado_id?: string;
          conteudo?: string;
          created_at?: string;
          id?: string;
          interno?: boolean;
          read_at?: string | null;
          whatsapp_message_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "chamado_mensagens_chamado_id_fkey";
            columns: ["chamado_id"];
            isOneToOne: false;
            referencedRelation: "chamados";
            referencedColumns: ["id"];
          },
        ];
      };
      chamados: {
        Row: {
          assunto: string;
          atribuido_user_id: string | null;
          canal_origem: Database["public"]["Enums"]["chamado_canal"];
          categoria: Database["public"]["Enums"]["chamado_categoria"];
          contexto: Json;
          created_at: string;
          csat_comentario: string | null;
          csat_nota: number | null;
          fechado_em: string | null;
          id: string;
          numero: string;
          primeira_resposta_em: string | null;
          prioridade: Database["public"]["Enums"]["chamado_prioridade"];
          resolvido_em: string | null;
          responsavel_tipo: Database["public"]["Enums"]["chamado_responsavel_tipo"];
          sla_prazo_primeira_resposta: string | null;
          sla_prazo_resolucao: string | null;
          solicitante_email: string | null;
          solicitante_nome: string | null;
          solicitante_telefone: string | null;
          solicitante_tipo: Database["public"]["Enums"]["chamado_solicitante_tipo"];
          solicitante_user_id: string | null;
          status: Database["public"]["Enums"]["chamado_status"];
          tenant_id: string | null;
          updated_at: string;
        };
        Insert: {
          assunto: string;
          atribuido_user_id?: string | null;
          canal_origem?: Database["public"]["Enums"]["chamado_canal"];
          categoria?: Database["public"]["Enums"]["chamado_categoria"];
          contexto?: Json;
          created_at?: string;
          csat_comentario?: string | null;
          csat_nota?: number | null;
          fechado_em?: string | null;
          id?: string;
          numero: string;
          primeira_resposta_em?: string | null;
          prioridade?: Database["public"]["Enums"]["chamado_prioridade"];
          resolvido_em?: string | null;
          responsavel_tipo: Database["public"]["Enums"]["chamado_responsavel_tipo"];
          sla_prazo_primeira_resposta?: string | null;
          sla_prazo_resolucao?: string | null;
          solicitante_email?: string | null;
          solicitante_nome?: string | null;
          solicitante_telefone?: string | null;
          solicitante_tipo: Database["public"]["Enums"]["chamado_solicitante_tipo"];
          solicitante_user_id?: string | null;
          status?: Database["public"]["Enums"]["chamado_status"];
          tenant_id?: string | null;
          updated_at?: string;
        };
        Update: {
          assunto?: string;
          atribuido_user_id?: string | null;
          canal_origem?: Database["public"]["Enums"]["chamado_canal"];
          categoria?: Database["public"]["Enums"]["chamado_categoria"];
          contexto?: Json;
          created_at?: string;
          csat_comentario?: string | null;
          csat_nota?: number | null;
          fechado_em?: string | null;
          id?: string;
          numero?: string;
          primeira_resposta_em?: string | null;
          prioridade?: Database["public"]["Enums"]["chamado_prioridade"];
          resolvido_em?: string | null;
          responsavel_tipo?: Database["public"]["Enums"]["chamado_responsavel_tipo"];
          sla_prazo_primeira_resposta?: string | null;
          sla_prazo_resolucao?: string | null;
          solicitante_email?: string | null;
          solicitante_nome?: string | null;
          solicitante_telefone?: string | null;
          solicitante_tipo?: Database["public"]["Enums"]["chamado_solicitante_tipo"];
          solicitante_user_id?: string | null;
          status?: Database["public"]["Enums"]["chamado_status"];
          tenant_id?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chamados_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_conversations: {
        Row: {
          assunto: string | null;
          corretor_user_id: string | null;
          created_at: string;
          id: string;
          imovel_id: string;
          interessado_user_id: string;
          last_message_at: string;
          last_message_preview: string | null;
          last_sender_role: string | null;
          tenant_id: string;
          unread_corretor: number;
          unread_interessado: number;
          updated_at: string;
        };
        Insert: {
          assunto?: string | null;
          corretor_user_id?: string | null;
          created_at?: string;
          id?: string;
          imovel_id: string;
          interessado_user_id: string;
          last_message_at?: string;
          last_message_preview?: string | null;
          last_sender_role?: string | null;
          tenant_id: string;
          unread_corretor?: number;
          unread_interessado?: number;
          updated_at?: string;
        };
        Update: {
          assunto?: string | null;
          corretor_user_id?: string | null;
          created_at?: string;
          id?: string;
          imovel_id?: string;
          interessado_user_id?: string;
          last_message_at?: string;
          last_message_preview?: string | null;
          last_sender_role?: string | null;
          tenant_id?: string;
          unread_corretor?: number;
          unread_interessado?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      chat_messages: {
        Row: {
          content: string;
          conversation_id: string;
          created_at: string;
          id: string;
          kind: string;
          read_at: string | null;
          sender_role: string;
          sender_user_id: string;
          tenant_id: string;
        };
        Insert: {
          content: string;
          conversation_id: string;
          created_at?: string;
          id?: string;
          kind?: string;
          read_at?: string | null;
          sender_role: string;
          sender_user_id: string;
          tenant_id: string;
        };
        Update: {
          content?: string;
          conversation_id?: string;
          created_at?: string;
          id?: string;
          kind?: string;
          read_at?: string | null;
          sender_role?: string;
          sender_user_id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "chat_messages_conversation_id_fkey";
            columns: ["conversation_id"];
            isOneToOne: false;
            referencedRelation: "chat_conversations";
            referencedColumns: ["id"];
          },
        ];
      };
      chat_quick_replies: {
        Row: {
          ativo: boolean;
          content: string;
          created_at: string;
          id: string;
          label: string;
          ordem: number;
          tenant_id: string;
        };
        Insert: {
          ativo?: boolean;
          content: string;
          created_at?: string;
          id?: string;
          label: string;
          ordem?: number;
          tenant_id: string;
        };
        Update: {
          ativo?: boolean;
          content?: string;
          created_at?: string;
          id?: string;
          label?: string;
          ordem?: number;
          tenant_id?: string;
        };
        Relationships: [];
      };
      checklist_template_itens: {
        Row: {
          etapa: string;
          id: string;
          obrigatorio: boolean;
          ordem: number;
          template_id: string;
          tenant_id: string;
          titulo: string;
        };
        Insert: {
          etapa: string;
          id?: string;
          obrigatorio?: boolean;
          ordem?: number;
          template_id: string;
          tenant_id: string;
          titulo: string;
        };
        Update: {
          etapa?: string;
          id?: string;
          obrigatorio?: boolean;
          ordem?: number;
          template_id?: string;
          tenant_id?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checklist_template_itens_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "checklist_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      checklist_templates: {
        Row: {
          ativo: boolean;
          created_at: string;
          id: string;
          nome: string;
          padrao: boolean;
          tenant_id: string;
          tipo: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          nome: string;
          padrao?: boolean;
          tenant_id: string;
          tipo?: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          nome?: string;
          padrao?: boolean;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "checklist_templates_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      cobrancas_mercadopago: {
        Row: {
          contrato_id: string | null;
          created_at: string;
          criado_por: string | null;
          id: string;
          link_pagamento: string | null;
          marketplace_fee: number;
          mp_payment_id: string | null;
          mp_preference_id: string | null;
          origem_id: string;
          origem_tipo: string;
          paid_at: string | null;
          status: string;
          tenant_id: string;
          updated_at: string;
          valor: number;
        };
        Insert: {
          contrato_id?: string | null;
          created_at?: string;
          criado_por?: string | null;
          id?: string;
          link_pagamento?: string | null;
          marketplace_fee?: number;
          mp_payment_id?: string | null;
          mp_preference_id?: string | null;
          origem_id: string;
          origem_tipo: string;
          paid_at?: string | null;
          status?: string;
          tenant_id: string;
          updated_at?: string;
          valor: number;
        };
        Update: {
          contrato_id?: string | null;
          created_at?: string;
          criado_por?: string | null;
          id?: string;
          link_pagamento?: string | null;
          marketplace_fee?: number;
          mp_payment_id?: string | null;
          mp_preference_id?: string | null;
          origem_id?: string;
          origem_tipo?: string;
          paid_at?: string | null;
          status?: string;
          tenant_id?: string;
          updated_at?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "cobrancas_mercadopago_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cobrancas_mercadopago_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      cobrancas_mercadopago_eventos: {
        Row: {
          cobranca_id: string | null;
          created_at: string;
          event_type: string | null;
          id: string;
          mp_notification_id: string;
          processed_at: string | null;
          raw_payload: Json | null;
          tenant_id: string | null;
        };
        Insert: {
          cobranca_id?: string | null;
          created_at?: string;
          event_type?: string | null;
          id?: string;
          mp_notification_id: string;
          processed_at?: string | null;
          raw_payload?: Json | null;
          tenant_id?: string | null;
        };
        Update: {
          cobranca_id?: string | null;
          created_at?: string;
          event_type?: string | null;
          id?: string;
          mp_notification_id?: string;
          processed_at?: string | null;
          raw_payload?: Json | null;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "cobrancas_mercadopago_eventos_cobranca_id_fkey";
            columns: ["cobranca_id"];
            isOneToOne: false;
            referencedRelation: "cobrancas_mercadopago";
            referencedColumns: ["id"];
          },
        ];
      };
      comissoes: {
        Row: {
          contrato_id: string | null;
          corretor_id: string;
          created_at: string;
          created_by: string | null;
          data_pagamento: string | null;
          data_prevista: string | null;
          id: string;
          lancamento_id: string | null;
          observacoes: string | null;
          percentual: number | null;
          status: Database["public"]["Enums"]["comissao_status"];
          tenant_id: string;
          updated_at: string;
          valor: number;
        };
        Insert: {
          contrato_id?: string | null;
          corretor_id: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_prevista?: string | null;
          id?: string;
          lancamento_id?: string | null;
          observacoes?: string | null;
          percentual?: number | null;
          status?: Database["public"]["Enums"]["comissao_status"];
          tenant_id: string;
          updated_at?: string;
          valor?: number;
        };
        Update: {
          contrato_id?: string | null;
          corretor_id?: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_prevista?: string | null;
          id?: string;
          lancamento_id?: string | null;
          observacoes?: string | null;
          percentual?: number | null;
          status?: Database["public"]["Enums"]["comissao_status"];
          tenant_id?: string;
          updated_at?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "comissoes_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comissoes_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "comissoes_lancamento_id_fkey";
            columns: ["lancamento_id"];
            isOneToOne: false;
            referencedRelation: "lancamentos_financeiros";
            referencedColumns: ["id"];
          },
        ];
      };
      condicoes_comerciais_imovel: {
        Row: {
          congelado_em: string;
          imovel_id: string;
          pct_admin_aluguel: number | null;
          pct_primeiro_aluguel: number | null;
          pct_venda: number | null;
        };
        Insert: {
          congelado_em?: string;
          imovel_id: string;
          pct_admin_aluguel?: number | null;
          pct_primeiro_aluguel?: number | null;
          pct_venda?: number | null;
        };
        Update: {
          congelado_em?: string;
          imovel_id?: string;
          pct_admin_aluguel?: number | null;
          pct_primeiro_aluguel?: number | null;
          pct_venda?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "condicoes_comerciais_imovel_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: true;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
        ];
      };
      construtora_fontes_ingestao: {
        Row: {
          ativo: boolean;
          construtora_id: string;
          created_at: string;
          id: string;
          intervalo_horas: number;
          nome: string;
          origem: string;
          tipo_alvo: string;
          ultima_execucao: string | null;
          updated_at: string;
          url: string;
        };
        Insert: {
          ativo?: boolean;
          construtora_id: string;
          created_at?: string;
          id?: string;
          intervalo_horas?: number;
          nome: string;
          origem?: string;
          tipo_alvo: string;
          ultima_execucao?: string | null;
          updated_at?: string;
          url: string;
        };
        Update: {
          ativo?: boolean;
          construtora_id?: string;
          created_at?: string;
          id?: string;
          intervalo_horas?: number;
          nome?: string;
          origem?: string;
          tipo_alvo?: string;
          ultima_execucao?: string | null;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "construtora_fontes_ingestao_construtora_id_fkey";
            columns: ["construtora_id"];
            isOneToOne: false;
            referencedRelation: "construtoras";
            referencedColumns: ["id"];
          },
        ];
      };
      construtora_ingestao_aprovacoes: {
        Row: {
          aprovado_por: string;
          corretor_id: string | null;
          created_at: string;
          empreendimento_id: string | null;
          id: string;
          imovel_id: string | null;
          lote_id: string;
          tenant_id: string;
        };
        Insert: {
          aprovado_por: string;
          corretor_id?: string | null;
          created_at?: string;
          empreendimento_id?: string | null;
          id?: string;
          imovel_id?: string | null;
          lote_id: string;
          tenant_id: string;
        };
        Update: {
          aprovado_por?: string;
          corretor_id?: string | null;
          created_at?: string;
          empreendimento_id?: string | null;
          id?: string;
          imovel_id?: string | null;
          lote_id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "construtora_ingestao_aprovacoes_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_aprovacoes_empreendimento_id_fkey";
            columns: ["empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_aprovacoes_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_aprovacoes_lote_id_fkey";
            columns: ["lote_id"];
            isOneToOne: false;
            referencedRelation: "construtora_ingestao_lotes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_aprovacoes_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      construtora_ingestao_lotes: {
        Row: {
          construtora_id: string;
          created_at: string;
          dados_extraidos: Json;
          empreendimento_id: string | null;
          erro_mensagem: string | null;
          fonte_id: string;
          id: string;
          imovel_id: string | null;
          link_origem: string;
          nome_bruto: string;
          revisado_em: string | null;
          revisado_por: string | null;
          status: string;
          tipo_alvo_override: string | null;
          updated_at: string;
        };
        Insert: {
          construtora_id: string;
          created_at?: string;
          dados_extraidos?: Json;
          empreendimento_id?: string | null;
          erro_mensagem?: string | null;
          fonte_id: string;
          id?: string;
          imovel_id?: string | null;
          link_origem: string;
          nome_bruto: string;
          revisado_em?: string | null;
          revisado_por?: string | null;
          status?: string;
          tipo_alvo_override?: string | null;
          updated_at?: string;
        };
        Update: {
          construtora_id?: string;
          created_at?: string;
          dados_extraidos?: Json;
          empreendimento_id?: string | null;
          erro_mensagem?: string | null;
          fonte_id?: string;
          id?: string;
          imovel_id?: string | null;
          link_origem?: string;
          nome_bruto?: string;
          revisado_em?: string | null;
          revisado_por?: string | null;
          status?: string;
          tipo_alvo_override?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "construtora_ingestao_lotes_construtora_id_fkey";
            columns: ["construtora_id"];
            isOneToOne: false;
            referencedRelation: "construtoras";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_lotes_empreendimento_id_fkey";
            columns: ["empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_lotes_fonte_id_fkey";
            columns: ["fonte_id"];
            isOneToOne: false;
            referencedRelation: "construtora_fontes_ingestao";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_ingestao_lotes_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
        ];
      };
      construtora_ingestao_midias: {
        Row: {
          aprovada: boolean;
          created_at: string;
          id: string;
          legenda_ia: string | null;
          lote_id: string;
          origem_drive_id: string | null;
          origem_url: string | null;
          recomendada: boolean;
          score_ia: number | null;
          storage_path: string | null;
          thumbnail_url: string | null;
          tipo: string;
        };
        Insert: {
          aprovada?: boolean;
          created_at?: string;
          id?: string;
          legenda_ia?: string | null;
          lote_id: string;
          origem_drive_id?: string | null;
          origem_url?: string | null;
          recomendada?: boolean;
          score_ia?: number | null;
          storage_path?: string | null;
          thumbnail_url?: string | null;
          tipo: string;
        };
        Update: {
          aprovada?: boolean;
          created_at?: string;
          id?: string;
          legenda_ia?: string | null;
          lote_id?: string;
          origem_drive_id?: string | null;
          origem_url?: string | null;
          recomendada?: boolean;
          score_ia?: number | null;
          storage_path?: string | null;
          thumbnail_url?: string | null;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "construtora_ingestao_midias_lote_id_fkey";
            columns: ["lote_id"];
            isOneToOne: false;
            referencedRelation: "construtora_ingestao_lotes";
            referencedColumns: ["id"];
          },
        ];
      };
      construtora_tenant_parceria: {
        Row: {
          construtora_id: string;
          created_at: string;
          criado_por: string;
          id: string;
          status: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          construtora_id: string;
          created_at?: string;
          criado_por?: string;
          id?: string;
          status?: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          construtora_id?: string;
          created_at?: string;
          criado_por?: string;
          id?: string;
          status?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "construtora_tenant_parceria_construtora_id_fkey";
            columns: ["construtora_id"];
            isOneToOne: false;
            referencedRelation: "construtoras";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "construtora_tenant_parceria_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      construtoras: {
        Row: {
          ativo: boolean;
          cnpj: string | null;
          created_at: string;
          descricao: string | null;
          email: string | null;
          endereco_bairro: string | null;
          endereco_cep: string | null;
          endereco_cidade: string | null;
          endereco_logradouro: string | null;
          endereco_numero: string | null;
          endereco_uf: string | null;
          exibir_no_rodape: boolean;
          id: string;
          logo_url: string | null;
          nome: string;
          site: string | null;
          slug: string;
          telefone: string | null;
          updated_at: string;
          user_id: string | null;
        };
        Insert: {
          ativo?: boolean;
          cnpj?: string | null;
          created_at?: string;
          descricao?: string | null;
          email?: string | null;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          exibir_no_rodape?: boolean;
          id?: string;
          logo_url?: string | null;
          nome: string;
          site?: string | null;
          slug: string;
          telefone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Update: {
          ativo?: boolean;
          cnpj?: string | null;
          created_at?: string;
          descricao?: string | null;
          email?: string | null;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          exibir_no_rodape?: boolean;
          id?: string;
          logo_url?: string | null;
          nome?: string;
          site?: string | null;
          slug?: string;
          telefone?: string | null;
          updated_at?: string;
          user_id?: string | null;
        };
        Relationships: [];
      };
      consultas_credito: {
        Row: {
          consentimento_em: string;
          cpf_mascarado: string;
          created_at: string;
          finalidade: string;
          id: string;
          parte_id: string | null;
          provedor: string;
          resultado: Json;
          tenant_id: string;
          usuario_id: string | null;
        };
        Insert: {
          consentimento_em: string;
          cpf_mascarado: string;
          created_at?: string;
          finalidade: string;
          id?: string;
          parte_id?: string | null;
          provedor: string;
          resultado?: Json;
          tenant_id: string;
          usuario_id?: string | null;
        };
        Update: {
          consentimento_em?: string;
          cpf_mascarado?: string;
          created_at?: string;
          finalidade?: string;
          id?: string;
          parte_id?: string | null;
          provedor?: string;
          resultado?: Json;
          tenant_id?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "consultas_credito_parte_id_fkey";
            columns: ["parte_id"];
            isOneToOne: false;
            referencedRelation: "contrato_partes";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consultas_credito_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_checklist: {
        Row: {
          concluido: boolean;
          concluido_em: string | null;
          concluido_por: string | null;
          contrato_id: string;
          created_at: string;
          documento_id: string | null;
          etapa: string;
          id: string;
          obrigatorio: boolean;
          observacoes: string | null;
          ordem: number;
          tenant_id: string;
          titulo: string;
        };
        Insert: {
          concluido?: boolean;
          concluido_em?: string | null;
          concluido_por?: string | null;
          contrato_id: string;
          created_at?: string;
          documento_id?: string | null;
          etapa: string;
          id?: string;
          obrigatorio?: boolean;
          observacoes?: string | null;
          ordem?: number;
          tenant_id: string;
          titulo: string;
        };
        Update: {
          concluido?: boolean;
          concluido_em?: string | null;
          concluido_por?: string | null;
          contrato_id?: string;
          created_at?: string;
          documento_id?: string | null;
          etapa?: string;
          id?: string;
          obrigatorio?: boolean;
          observacoes?: string | null;
          ordem?: number;
          tenant_id?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_checklist_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_checklist_documento_id_fkey";
            columns: ["documento_id"];
            isOneToOne: false;
            referencedRelation: "contrato_documentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_checklist_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_dados_pagamento: {
        Row: {
          agencia: string | null;
          banco: string | null;
          chave_pix: string | null;
          conta: string | null;
          contrato_id: string;
          created_at: string;
          id: string;
          tenant_id: string;
          tipo_chave_pix: string | null;
          updated_at: string;
        };
        Insert: {
          agencia?: string | null;
          banco?: string | null;
          chave_pix?: string | null;
          conta?: string | null;
          contrato_id: string;
          created_at?: string;
          id?: string;
          tenant_id: string;
          tipo_chave_pix?: string | null;
          updated_at?: string;
        };
        Update: {
          agencia?: string | null;
          banco?: string | null;
          chave_pix?: string | null;
          conta?: string | null;
          contrato_id?: string;
          created_at?: string;
          id?: string;
          tenant_id?: string;
          tipo_chave_pix?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_dados_pagamento_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: true;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_dados_pagamento_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_documentos: {
        Row: {
          categoria: string;
          contrato_id: string;
          created_at: string;
          documento_anterior_id: string | null;
          id: string;
          nome_original: string;
          storage_path: string;
          tamanho_bytes: number | null;
          tenant_id: string;
          uploaded_by: string | null;
          validade: string | null;
          versao: number;
        };
        Insert: {
          categoria: string;
          contrato_id: string;
          created_at?: string;
          documento_anterior_id?: string | null;
          id?: string;
          nome_original: string;
          storage_path: string;
          tamanho_bytes?: number | null;
          tenant_id: string;
          uploaded_by?: string | null;
          validade?: string | null;
          versao?: number;
        };
        Update: {
          categoria?: string;
          contrato_id?: string;
          created_at?: string;
          documento_anterior_id?: string | null;
          id?: string;
          nome_original?: string;
          storage_path?: string;
          tamanho_bytes?: number | null;
          tenant_id?: string;
          uploaded_by?: string | null;
          validade?: string | null;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_documentos_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_documentos_documento_anterior_id_fkey";
            columns: ["documento_anterior_id"];
            isOneToOne: false;
            referencedRelation: "contrato_documentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_documentos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_etapas: {
        Row: {
          concluida_em: string | null;
          contrato_id: string;
          created_at: string;
          etapa: string;
          id: string;
          iniciada_em: string;
          observacoes: string | null;
          responsavel_user_id: string | null;
          tenant_id: string;
        };
        Insert: {
          concluida_em?: string | null;
          contrato_id: string;
          created_at?: string;
          etapa: string;
          id?: string;
          iniciada_em?: string;
          observacoes?: string | null;
          responsavel_user_id?: string | null;
          tenant_id: string;
        };
        Update: {
          concluida_em?: string | null;
          contrato_id?: string;
          created_at?: string;
          etapa?: string;
          id?: string;
          iniciada_em?: string;
          observacoes?: string | null;
          responsavel_user_id?: string | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_etapas_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_etapas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_modelos: {
        Row: {
          contrato_id: string;
          created_at: string;
          id: string;
          template_id: string;
          tenant_id: string;
        };
        Insert: {
          contrato_id: string;
          created_at?: string;
          id?: string;
          template_id: string;
          tenant_id: string;
        };
        Update: {
          contrato_id?: string;
          created_at?: string;
          id?: string;
          template_id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_modelos_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_modelos_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "contrato_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_modelos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_parcelas: {
        Row: {
          asaas_payment_id: string | null;
          boleto_url: string | null;
          cobranca_status: string | null;
          contrato_id: string;
          created_at: string;
          created_by: string | null;
          data_pagamento: string | null;
          data_vencimento: string;
          encargos_detalhe: Json;
          encargos_incluidos: number;
          id: string;
          lancamento_id: string | null;
          linha_digitavel: string | null;
          numero: number;
          observacoes: string | null;
          pix_copia_cola: string | null;
          pix_qrcode_url: string | null;
          status: Database["public"]["Enums"]["financeiro_status"];
          tenant_id: string;
          tipo: Database["public"]["Enums"]["contrato_parcela_tipo"];
          ultimo_aviso_em: string | null;
          updated_at: string;
          valor: number;
          valor_base: number | null;
        };
        Insert: {
          asaas_payment_id?: string | null;
          boleto_url?: string | null;
          cobranca_status?: string | null;
          contrato_id: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_vencimento: string;
          encargos_detalhe?: Json;
          encargos_incluidos?: number;
          id?: string;
          lancamento_id?: string | null;
          linha_digitavel?: string | null;
          numero: number;
          observacoes?: string | null;
          pix_copia_cola?: string | null;
          pix_qrcode_url?: string | null;
          status?: Database["public"]["Enums"]["financeiro_status"];
          tenant_id: string;
          tipo?: Database["public"]["Enums"]["contrato_parcela_tipo"];
          ultimo_aviso_em?: string | null;
          updated_at?: string;
          valor?: number;
          valor_base?: number | null;
        };
        Update: {
          asaas_payment_id?: string | null;
          boleto_url?: string | null;
          cobranca_status?: string | null;
          contrato_id?: string;
          created_at?: string;
          created_by?: string | null;
          data_pagamento?: string | null;
          data_vencimento?: string;
          encargos_detalhe?: Json;
          encargos_incluidos?: number;
          id?: string;
          lancamento_id?: string | null;
          linha_digitavel?: string | null;
          numero?: number;
          observacoes?: string | null;
          pix_copia_cola?: string | null;
          pix_qrcode_url?: string | null;
          status?: Database["public"]["Enums"]["financeiro_status"];
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["contrato_parcela_tipo"];
          ultimo_aviso_em?: string | null;
          updated_at?: string;
          valor?: number;
          valor_base?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_parcelas_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_parcelas_lancamento_id_fkey";
            columns: ["lancamento_id"];
            isOneToOne: false;
            referencedRelation: "lancamentos_financeiros";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_parcelas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_partes: {
        Row: {
          assinatura_referencia_externa: string | null;
          assinatura_status: string;
          bairro: string | null;
          cep: string | null;
          chave_pix: string | null;
          cidade: string | null;
          complemento: string | null;
          conjuge: Json | null;
          contrato_id: string;
          created_at: string;
          creci: string | null;
          data_nascimento: string | null;
          documento: string | null;
          email: string | null;
          endereco: string | null;
          estado_civil: string | null;
          id: string;
          logradouro: string | null;
          nacionalidade: string | null;
          nome: string;
          numero: string | null;
          papel: Database["public"]["Enums"]["parte_papel"];
          percentual_participacao: number | null;
          profissao: string | null;
          responsabilidade: string | null;
          rg: string | null;
          telefone: string | null;
          tenant_id: string;
          uf: string | null;
        };
        Insert: {
          assinatura_referencia_externa?: string | null;
          assinatura_status?: string;
          bairro?: string | null;
          cep?: string | null;
          chave_pix?: string | null;
          cidade?: string | null;
          complemento?: string | null;
          conjuge?: Json | null;
          contrato_id: string;
          created_at?: string;
          creci?: string | null;
          data_nascimento?: string | null;
          documento?: string | null;
          email?: string | null;
          endereco?: string | null;
          estado_civil?: string | null;
          id?: string;
          logradouro?: string | null;
          nacionalidade?: string | null;
          nome: string;
          numero?: string | null;
          papel: Database["public"]["Enums"]["parte_papel"];
          percentual_participacao?: number | null;
          profissao?: string | null;
          responsabilidade?: string | null;
          rg?: string | null;
          telefone?: string | null;
          tenant_id: string;
          uf?: string | null;
        };
        Update: {
          assinatura_referencia_externa?: string | null;
          assinatura_status?: string;
          bairro?: string | null;
          cep?: string | null;
          chave_pix?: string | null;
          cidade?: string | null;
          complemento?: string | null;
          conjuge?: Json | null;
          contrato_id?: string;
          created_at?: string;
          creci?: string | null;
          data_nascimento?: string | null;
          documento?: string | null;
          email?: string | null;
          endereco?: string | null;
          estado_civil?: string | null;
          id?: string;
          logradouro?: string | null;
          nacionalidade?: string | null;
          nome?: string;
          numero?: string | null;
          papel?: Database["public"]["Enums"]["parte_papel"];
          percentual_participacao?: number | null;
          profissao?: string | null;
          responsabilidade?: string | null;
          rg?: string | null;
          telefone?: string | null;
          tenant_id?: string;
          uf?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_partes_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato_templates: {
        Row: {
          ativo: boolean;
          conteudo: string;
          created_at: string;
          created_by: string | null;
          id: string;
          nome: string;
          tenant_id: string;
          tipo: Database["public"]["Enums"]["contrato_tipo"];
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          conteudo?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          nome: string;
          tenant_id: string;
          tipo?: Database["public"]["Enums"]["contrato_tipo"];
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          conteudo?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          nome?: string;
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["contrato_tipo"];
          updated_at?: string;
        };
        Relationships: [];
      };
      contratos: {
        Row: {
          arquivo_path: string | null;
          assinatura_status: string;
          carencia_dias: number | null;
          centro_custo_id: string | null;
          chaves_entregues_em: string | null;
          chaves_observacoes: string | null;
          comissao_percentual: number | null;
          comissao_primeiro_aluguel_retida: boolean;
          comissao_valor: number | null;
          corretor_id: string | null;
          created_at: string;
          created_by: string | null;
          data_fim: string | null;
          data_inicio: string | null;
          data_primeira_parcela: string | null;
          deduzir_encargos_do_locador: boolean;
          dia_vencimento: number | null;
          encargos_na_cobranca: Json;
          encerrado_em: string | null;
          encerramento_motivo: string | null;
          encerramento_tipo: string | null;
          etapa_atual: string;
          id: string;
          imovel_id: string | null;
          indice_reajuste: string;
          lead_id: string | null;
          numero: string | null;
          numero_parcelas: number | null;
          observacoes: string | null;
          prazo_aviso_previo_dias: number | null;
          prazo_entrega_dias: number | null;
          prazo_rescisao_dias: number | null;
          quantidade_renovacoes: number;
          renovacao_automatica: boolean;
          renovacoes: Json;
          status: Database["public"]["Enums"]["contrato_status"];
          taxa_administracao_percentual: number | null;
          taxas_adicionais: Json;
          tenant_id: string;
          termo_aditivo: string | null;
          tipo: Database["public"]["Enums"]["contrato_tipo"];
          updated_at: string;
          valor: number;
          valor_condominio: number | null;
          valor_entrada: number | null;
          valor_iptu: number | null;
          valor_seguro: number | null;
          valor_sinal: number | null;
        };
        Insert: {
          arquivo_path?: string | null;
          assinatura_status?: string;
          carencia_dias?: number | null;
          centro_custo_id?: string | null;
          chaves_entregues_em?: string | null;
          chaves_observacoes?: string | null;
          comissao_percentual?: number | null;
          comissao_primeiro_aluguel_retida?: boolean;
          comissao_valor?: number | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_fim?: string | null;
          data_inicio?: string | null;
          data_primeira_parcela?: string | null;
          deduzir_encargos_do_locador?: boolean;
          dia_vencimento?: number | null;
          encargos_na_cobranca?: Json;
          encerrado_em?: string | null;
          encerramento_motivo?: string | null;
          encerramento_tipo?: string | null;
          etapa_atual?: string;
          id?: string;
          imovel_id?: string | null;
          indice_reajuste?: string;
          lead_id?: string | null;
          numero?: string | null;
          numero_parcelas?: number | null;
          observacoes?: string | null;
          prazo_aviso_previo_dias?: number | null;
          prazo_entrega_dias?: number | null;
          prazo_rescisao_dias?: number | null;
          quantidade_renovacoes?: number;
          renovacao_automatica?: boolean;
          renovacoes?: Json;
          status?: Database["public"]["Enums"]["contrato_status"];
          taxa_administracao_percentual?: number | null;
          taxas_adicionais?: Json;
          tenant_id: string;
          termo_aditivo?: string | null;
          tipo?: Database["public"]["Enums"]["contrato_tipo"];
          updated_at?: string;
          valor?: number;
          valor_condominio?: number | null;
          valor_entrada?: number | null;
          valor_iptu?: number | null;
          valor_seguro?: number | null;
          valor_sinal?: number | null;
        };
        Update: {
          arquivo_path?: string | null;
          assinatura_status?: string;
          carencia_dias?: number | null;
          centro_custo_id?: string | null;
          chaves_entregues_em?: string | null;
          chaves_observacoes?: string | null;
          comissao_percentual?: number | null;
          comissao_primeiro_aluguel_retida?: boolean;
          comissao_valor?: number | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_fim?: string | null;
          data_inicio?: string | null;
          data_primeira_parcela?: string | null;
          deduzir_encargos_do_locador?: boolean;
          dia_vencimento?: number | null;
          encargos_na_cobranca?: Json;
          encerrado_em?: string | null;
          encerramento_motivo?: string | null;
          encerramento_tipo?: string | null;
          etapa_atual?: string;
          id?: string;
          imovel_id?: string | null;
          indice_reajuste?: string;
          lead_id?: string | null;
          numero?: string | null;
          numero_parcelas?: number | null;
          observacoes?: string | null;
          prazo_aviso_previo_dias?: number | null;
          prazo_entrega_dias?: number | null;
          prazo_rescisao_dias?: number | null;
          quantidade_renovacoes?: number;
          renovacao_automatica?: boolean;
          renovacoes?: Json;
          status?: Database["public"]["Enums"]["contrato_status"];
          taxa_administracao_percentual?: number | null;
          taxas_adicionais?: Json;
          tenant_id?: string;
          termo_aditivo?: string | null;
          tipo?: Database["public"]["Enums"]["contrato_tipo"];
          updated_at?: string;
          valor?: number;
          valor_condominio?: number | null;
          valor_entrada?: number | null;
          valor_iptu?: number | null;
          valor_seguro?: number | null;
          valor_sinal?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "contratos_centro_custo_id_fkey";
            columns: ["centro_custo_id"];
            isOneToOne: false;
            referencedRelation: "centros_custo";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contratos_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
        ];
      };
      conversion_widgets: {
        Row: {
          ativo: boolean;
          configuracoes_adicionais: Json;
          cor_fundo: string | null;
          cor_texto: string | null;
          created_at: string;
          id: string;
          leads_count: number;
          nome: string;
          posicao: string;
          slug: string;
          telefone_whatsapp: string | null;
          tenant_id: string;
          texto_cta: string | null;
          texto_whatsapp: string | null;
          tipo: string;
          updated_at: string;
          views_count: number;
        };
        Insert: {
          ativo?: boolean;
          configuracoes_adicionais?: Json;
          cor_fundo?: string | null;
          cor_texto?: string | null;
          created_at?: string;
          id?: string;
          leads_count?: number;
          nome: string;
          posicao?: string;
          slug: string;
          telefone_whatsapp?: string | null;
          tenant_id: string;
          texto_cta?: string | null;
          texto_whatsapp?: string | null;
          tipo?: string;
          updated_at?: string;
          views_count?: number;
        };
        Update: {
          ativo?: boolean;
          configuracoes_adicionais?: Json;
          cor_fundo?: string | null;
          cor_texto?: string | null;
          created_at?: string;
          id?: string;
          leads_count?: number;
          nome?: string;
          posicao?: string;
          slug?: string;
          telefone_whatsapp?: string | null;
          tenant_id?: string;
          texto_cta?: string | null;
          texto_whatsapp?: string | null;
          tipo?: string;
          updated_at?: string;
          views_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "conversion_widgets_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      corretores: {
        Row: {
          ativo: boolean;
          bio: string | null;
          cargo: string | null;
          cirp_enviado_em: string | null;
          cirp_storage_path: string | null;
          comissao_padrao: number | null;
          created_at: string;
          creci: string | null;
          creci_uf: string | null;
          email: string | null;
          facebook: string | null;
          foto_url: string | null;
          id: string;
          instagram: string | null;
          linkedin: string | null;
          nome: string;
          publico: boolean;
          site: string | null;
          slug: string;
          telefone: string | null;
          tenant_id: string;
          updated_at: string;
          user_id: string | null;
          whatsapp: string | null;
        };
        Insert: {
          ativo?: boolean;
          bio?: string | null;
          cargo?: string | null;
          cirp_enviado_em?: string | null;
          cirp_storage_path?: string | null;
          comissao_padrao?: number | null;
          created_at?: string;
          creci?: string | null;
          creci_uf?: string | null;
          email?: string | null;
          facebook?: string | null;
          foto_url?: string | null;
          id?: string;
          instagram?: string | null;
          linkedin?: string | null;
          nome: string;
          publico?: boolean;
          site?: string | null;
          slug: string;
          telefone?: string | null;
          tenant_id: string;
          updated_at?: string;
          user_id?: string | null;
          whatsapp?: string | null;
        };
        Update: {
          ativo?: boolean;
          bio?: string | null;
          cargo?: string | null;
          cirp_enviado_em?: string | null;
          cirp_storage_path?: string | null;
          comissao_padrao?: number | null;
          created_at?: string;
          creci?: string | null;
          creci_uf?: string | null;
          email?: string | null;
          facebook?: string | null;
          foto_url?: string | null;
          id?: string;
          instagram?: string | null;
          linkedin?: string | null;
          nome?: string;
          publico?: boolean;
          site?: string | null;
          slug?: string;
          telefone?: string | null;
          tenant_id?: string;
          updated_at?: string;
          user_id?: string | null;
          whatsapp?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "corretores_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      denuncias_imovel: {
        Row: {
          created_at: string;
          denunciante_user_id: string | null;
          id: string;
          imovel_id: string;
          motivo: string;
        };
        Insert: {
          created_at?: string;
          denunciante_user_id?: string | null;
          id?: string;
          imovel_id: string;
          motivo: string;
        };
        Update: {
          created_at?: string;
          denunciante_user_id?: string | null;
          id?: string;
          imovel_id?: string;
          motivo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "denuncias_imovel_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
        ];
      };
      dimob_municipios: {
        Row: {
          codigo: string;
          nome: string;
          uf: string;
        };
        Insert: {
          codigo: string;
          nome: string;
          uf: string;
        };
        Update: {
          codigo?: string;
          nome?: string;
          uf?: string;
        };
        Relationships: [];
      };
      elearning_aulas: {
        Row: {
          arquivo_url: string | null;
          conteudo_html: string | null;
          conteudo_url: string | null;
          created_at: string | null;
          descricao: string | null;
          duracao: number | null;
          duracao_min: number | null;
          gratuita: boolean | null;
          id: string;
          link_externo: string | null;
          modulo_id: string;
          obrigatoria: boolean | null;
          ordem: number | null;
          tenant_id: string;
          tipo: string | null;
          titulo: string;
          updated_at: string | null;
          video_url: string | null;
        };
        Insert: {
          arquivo_url?: string | null;
          conteudo_html?: string | null;
          conteudo_url?: string | null;
          created_at?: string | null;
          descricao?: string | null;
          duracao?: number | null;
          duracao_min?: number | null;
          gratuita?: boolean | null;
          id?: string;
          link_externo?: string | null;
          modulo_id: string;
          obrigatoria?: boolean | null;
          ordem?: number | null;
          tenant_id: string;
          tipo?: string | null;
          titulo: string;
          updated_at?: string | null;
          video_url?: string | null;
        };
        Update: {
          arquivo_url?: string | null;
          conteudo_html?: string | null;
          conteudo_url?: string | null;
          created_at?: string | null;
          descricao?: string | null;
          duracao?: number | null;
          duracao_min?: number | null;
          gratuita?: boolean | null;
          id?: string;
          link_externo?: string | null;
          modulo_id?: string;
          obrigatoria?: boolean | null;
          ordem?: number | null;
          tenant_id?: string;
          tipo?: string | null;
          titulo?: string;
          updated_at?: string | null;
          video_url?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_aulas_modulo_id_fkey";
            columns: ["modulo_id"];
            isOneToOne: false;
            referencedRelation: "elearning_modulos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_aulas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_certificados: {
        Row: {
          codigo: string | null;
          curso_id: string;
          emitido_em: string | null;
          id: string;
          matricula_id: string;
          pdf_url: string | null;
          tenant_id: string;
          user_id: string;
        };
        Insert: {
          codigo?: string | null;
          curso_id: string;
          emitido_em?: string | null;
          id?: string;
          matricula_id: string;
          pdf_url?: string | null;
          tenant_id: string;
          user_id: string;
        };
        Update: {
          codigo?: string | null;
          curso_id?: string;
          emitido_em?: string | null;
          id?: string;
          matricula_id?: string;
          pdf_url?: string | null;
          tenant_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_certificados_curso_id_fkey";
            columns: ["curso_id"];
            isOneToOne: false;
            referencedRelation: "elearning_cursos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_certificados_matricula_id_fkey";
            columns: ["matricula_id"];
            isOneToOne: true;
            referencedRelation: "elearning_matriculas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_certificados_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_cursos: {
        Row: {
          carga_horaria_min: number | null;
          certificado: boolean | null;
          created_at: string | null;
          created_by: string | null;
          descricao: string | null;
          id: string;
          imagem_capa_url: string | null;
          nivel: string | null;
          ordem: number | null;
          slug: string | null;
          status: string | null;
          tenant_id: string;
          titulo: string;
          updated_at: string | null;
        };
        Insert: {
          carga_horaria_min?: number | null;
          certificado?: boolean | null;
          created_at?: string | null;
          created_by?: string | null;
          descricao?: string | null;
          id?: string;
          imagem_capa_url?: string | null;
          nivel?: string | null;
          ordem?: number | null;
          slug?: string | null;
          status?: string | null;
          tenant_id: string;
          titulo: string;
          updated_at?: string | null;
        };
        Update: {
          carga_horaria_min?: number | null;
          certificado?: boolean | null;
          created_at?: string | null;
          created_by?: string | null;
          descricao?: string | null;
          id?: string;
          imagem_capa_url?: string | null;
          nivel?: string | null;
          ordem?: number | null;
          slug?: string | null;
          status?: string | null;
          tenant_id?: string;
          titulo?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_cursos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_matriculas: {
        Row: {
          created_at: string | null;
          curso_id: string;
          data_conclusao: string | null;
          data_inicio: string | null;
          id: string;
          progresso: number | null;
          status: string | null;
          tenant_id: string;
          updated_at: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string | null;
          curso_id: string;
          data_conclusao?: string | null;
          data_inicio?: string | null;
          id?: string;
          progresso?: number | null;
          status?: string | null;
          tenant_id: string;
          updated_at?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string | null;
          curso_id?: string;
          data_conclusao?: string | null;
          data_inicio?: string | null;
          id?: string;
          progresso?: number | null;
          status?: string | null;
          tenant_id?: string;
          updated_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_matriculas_curso_id_fkey";
            columns: ["curso_id"];
            isOneToOne: false;
            referencedRelation: "elearning_cursos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_matriculas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_modulos: {
        Row: {
          created_at: string | null;
          curso_id: string;
          descricao: string | null;
          id: string;
          ordem: number | null;
          tenant_id: string;
          titulo: string;
          updated_at: string | null;
        };
        Insert: {
          created_at?: string | null;
          curso_id: string;
          descricao?: string | null;
          id?: string;
          ordem?: number | null;
          tenant_id: string;
          titulo: string;
          updated_at?: string | null;
        };
        Update: {
          created_at?: string | null;
          curso_id?: string;
          descricao?: string | null;
          id?: string;
          ordem?: number | null;
          tenant_id?: string;
          titulo?: string;
          updated_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_modulos_curso_id_fkey";
            columns: ["curso_id"];
            isOneToOne: false;
            referencedRelation: "elearning_cursos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_modulos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_progresso: {
        Row: {
          aula_id: string;
          concluida: boolean | null;
          concluida_em: string | null;
          created_at: string | null;
          id: string;
          matricula_id: string;
          nota_quiz: number | null;
          tempo_assistido: number | null;
          tenant_id: string;
          tentativas_quiz: number | null;
          updated_at: string | null;
          user_id: string;
        };
        Insert: {
          aula_id: string;
          concluida?: boolean | null;
          concluida_em?: string | null;
          created_at?: string | null;
          id?: string;
          matricula_id: string;
          nota_quiz?: number | null;
          tempo_assistido?: number | null;
          tenant_id: string;
          tentativas_quiz?: number | null;
          updated_at?: string | null;
          user_id: string;
        };
        Update: {
          aula_id?: string;
          concluida?: boolean | null;
          concluida_em?: string | null;
          created_at?: string | null;
          id?: string;
          matricula_id?: string;
          nota_quiz?: number | null;
          tempo_assistido?: number | null;
          tenant_id?: string;
          tentativas_quiz?: number | null;
          updated_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_progresso_aula_id_fkey";
            columns: ["aula_id"];
            isOneToOne: false;
            referencedRelation: "elearning_aulas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_progresso_matricula_id_fkey";
            columns: ["matricula_id"];
            isOneToOne: false;
            referencedRelation: "elearning_matriculas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_progresso_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_quiz_questoes: {
        Row: {
          enunciado: string;
          id: string;
          opcoes: Json | null;
          ordem: number | null;
          quiz_id: string;
          tipo: string | null;
        };
        Insert: {
          enunciado: string;
          id?: string;
          opcoes?: Json | null;
          ordem?: number | null;
          quiz_id: string;
          tipo?: string | null;
        };
        Update: {
          enunciado?: string;
          id?: string;
          opcoes?: Json | null;
          ordem?: number | null;
          quiz_id?: string;
          tipo?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_quiz_questoes_quiz_id_fkey";
            columns: ["quiz_id"];
            isOneToOne: false;
            referencedRelation: "elearning_quizzes";
            referencedColumns: ["id"];
          },
        ];
      };
      elearning_quizzes: {
        Row: {
          aula_id: string;
          created_at: string | null;
          id: string;
          nota_minima: number | null;
          tenant_id: string;
          tentativas: number | null;
          titulo: string;
        };
        Insert: {
          aula_id: string;
          created_at?: string | null;
          id?: string;
          nota_minima?: number | null;
          tenant_id: string;
          tentativas?: number | null;
          titulo: string;
        };
        Update: {
          aula_id?: string;
          created_at?: string | null;
          id?: string;
          nota_minima?: number | null;
          tenant_id?: string;
          tentativas?: number | null;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "elearning_quizzes_aula_id_fkey";
            columns: ["aula_id"];
            isOneToOne: false;
            referencedRelation: "elearning_aulas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "elearning_quizzes_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      email_send_log: {
        Row: {
          created_at: string;
          error_message: string | null;
          id: string;
          message_id: string | null;
          metadata: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Insert: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email: string;
          status: string;
          template_name: string;
        };
        Update: {
          created_at?: string;
          error_message?: string | null;
          id?: string;
          message_id?: string | null;
          metadata?: Json | null;
          recipient_email?: string;
          status?: string;
          template_name?: string;
        };
        Relationships: [];
      };
      email_send_state: {
        Row: {
          auth_email_ttl_minutes: number;
          batch_size: number;
          id: number;
          retry_after_until: string | null;
          send_delay_ms: number;
          transactional_email_ttl_minutes: number;
          updated_at: string;
        };
        Insert: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Update: {
          auth_email_ttl_minutes?: number;
          batch_size?: number;
          id?: number;
          retry_after_until?: string | null;
          send_delay_ms?: number;
          transactional_email_ttl_minutes?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      email_unsubscribe_tokens: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          token: string;
          used_at: string | null;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          token: string;
          used_at?: string | null;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          token?: string;
          used_at?: string | null;
        };
        Relationships: [];
      };
      empreendimento_reservas: {
        Row: {
          corretor_id: string | null;
          created_at: string;
          id: string;
          lead_id: string | null;
          observacoes: string | null;
          status: string;
          tenant_id: string;
          unidade_id: string;
          updated_at: string;
          validade: string;
        };
        Insert: {
          corretor_id?: string | null;
          created_at?: string;
          id?: string;
          lead_id?: string | null;
          observacoes?: string | null;
          status?: string;
          tenant_id: string;
          unidade_id: string;
          updated_at?: string;
          validade: string;
        };
        Update: {
          corretor_id?: string | null;
          created_at?: string;
          id?: string;
          lead_id?: string | null;
          observacoes?: string | null;
          status?: string;
          tenant_id?: string;
          unidade_id?: string;
          updated_at?: string;
          validade?: string;
        };
        Relationships: [
          {
            foreignKeyName: "empreendimento_reservas_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimento_reservas_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimento_reservas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimento_reservas_unidade_id_fkey";
            columns: ["unidade_id"];
            isOneToOne: false;
            referencedRelation: "empreendimento_unidades";
            referencedColumns: ["id"];
          },
        ];
      };
      empreendimento_unidades: {
        Row: {
          andar: number | null;
          area: number | null;
          bloco: string | null;
          created_at: string;
          empreendimento_id: string;
          id: string;
          numero: string;
          observacoes: string | null;
          preco: number | null;
          quartos: number | null;
          status: string;
          suites: number | null;
          tenant_id: string;
          tipo_planta: string | null;
          updated_at: string;
          vagas: number | null;
        };
        Insert: {
          andar?: number | null;
          area?: number | null;
          bloco?: string | null;
          created_at?: string;
          empreendimento_id: string;
          id?: string;
          numero: string;
          observacoes?: string | null;
          preco?: number | null;
          quartos?: number | null;
          status?: string;
          suites?: number | null;
          tenant_id: string;
          tipo_planta?: string | null;
          updated_at?: string;
          vagas?: number | null;
        };
        Update: {
          andar?: number | null;
          area?: number | null;
          bloco?: string | null;
          created_at?: string;
          empreendimento_id?: string;
          id?: string;
          numero?: string;
          observacoes?: string | null;
          preco?: number | null;
          quartos?: number | null;
          status?: string;
          suites?: number | null;
          tenant_id?: string;
          tipo_planta?: string | null;
          updated_at?: string;
          vagas?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "empreendimento_unidades_empreendimento_id_fkey";
            columns: ["empreendimento_id"];
            isOneToOne: false;
            referencedRelation: "empreendimentos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimento_unidades_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      empreendimentos: {
        Row: {
          cnpj_construtora: string | null;
          construtora: string | null;
          construtora_id: string | null;
          created_at: string;
          descricao: string | null;
          endereco_bairro: string | null;
          endereco_cep: string | null;
          endereco_cidade: string | null;
          endereco_logradouro: string | null;
          endereco_numero: string | null;
          endereco_uf: string | null;
          entrega_prevista: string | null;
          fase: string;
          fotos_urls: string[];
          id: string;
          latitude: number | null;
          longitude: number | null;
          nome: string;
          publicado: boolean;
          slug: string;
          tenant_id: string;
          unidades_total: number | null;
          updated_at: string;
        };
        Insert: {
          cnpj_construtora?: string | null;
          construtora?: string | null;
          construtora_id?: string | null;
          created_at?: string;
          descricao?: string | null;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          entrega_prevista?: string | null;
          fase?: string;
          fotos_urls?: string[];
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          nome: string;
          publicado?: boolean;
          slug: string;
          tenant_id: string;
          unidades_total?: number | null;
          updated_at?: string;
        };
        Update: {
          cnpj_construtora?: string | null;
          construtora?: string | null;
          construtora_id?: string | null;
          created_at?: string;
          descricao?: string | null;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          entrega_prevista?: string | null;
          fase?: string;
          fotos_urls?: string[];
          id?: string;
          latitude?: number | null;
          longitude?: number | null;
          nome?: string;
          publicado?: boolean;
          slug?: string;
          tenant_id?: string;
          unidades_total?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "empreendimentos_construtora_id_fkey";
            columns: ["construtora_id"];
            isOneToOne: false;
            referencedRelation: "construtoras";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "empreendimentos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      favoritos: {
        Row: {
          created_at: string;
          id: string;
          imovel_id: string;
          pasta: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          imovel_id: string;
          pasta?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          imovel_id?: string;
          pasta?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "favoritos_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
        ];
      };
      fornecedor_sync: {
        Row: {
          executado_em: string;
          fonte: string;
          relatorio: Json | null;
          snapshot: Json;
        };
        Insert: {
          executado_em?: string;
          fonte: string;
          relatorio?: Json | null;
          snapshot?: Json;
        };
        Update: {
          executado_em?: string;
          fonte?: string;
          relatorio?: Json | null;
          snapshot?: Json;
        };
        Relationships: [];
      };
      global_settings: {
        Row: {
          key: string;
          updated_at: string;
          value: Json;
        };
        Insert: {
          key: string;
          updated_at?: string;
          value?: Json;
        };
        Update: {
          key?: string;
          updated_at?: string;
          value?: Json;
        };
        Relationships: [];
      };
      google_ads_campanhas: {
        Row: {
          aprovado_em: string | null;
          aprovado_por: string | null;
          created_at: string;
          criado_por: string | null;
          duracao_dias: number;
          google_campaign_resource_name: string | null;
          id: string;
          margem_percentual: number;
          motivo_rejeicao: string | null;
          nome: string;
          orcamento_periodo: number;
          palavras_chave: string;
          payment_reference: string | null;
          status: string;
          tenant_id: string;
          tipo_conteudo: string;
          updated_at: string;
          valor_com_margem: number;
        };
        Insert: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          created_at?: string;
          criado_por?: string | null;
          duracao_dias: number;
          google_campaign_resource_name?: string | null;
          id?: string;
          margem_percentual?: number;
          motivo_rejeicao?: string | null;
          nome: string;
          orcamento_periodo: number;
          palavras_chave: string;
          payment_reference?: string | null;
          status?: string;
          tenant_id: string;
          tipo_conteudo?: string;
          updated_at?: string;
          valor_com_margem: number;
        };
        Update: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          created_at?: string;
          criado_por?: string | null;
          duracao_dias?: number;
          google_campaign_resource_name?: string | null;
          id?: string;
          margem_percentual?: number;
          motivo_rejeicao?: string | null;
          nome?: string;
          orcamento_periodo?: number;
          palavras_chave?: string;
          payment_reference?: string | null;
          status?: string;
          tenant_id?: string;
          tipo_conteudo?: string;
          updated_at?: string;
          valor_com_margem?: number;
        };
        Relationships: [
          {
            foreignKeyName: "google_ads_campanhas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      google_ads_config: {
        Row: {
          access_token: string | null;
          connected_at: string | null;
          connected_by: string | null;
          customer_id: string | null;
          id: string;
          refresh_token: string | null;
          singleton: boolean;
          token_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          access_token?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          customer_id?: string | null;
          id?: string;
          refresh_token?: string | null;
          singleton?: boolean;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          access_token?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          customer_id?: string | null;
          id?: string;
          refresh_token?: string | null;
          singleton?: boolean;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      imoveis: {
        Row: {
          aceita_financiamento: boolean;
          aceita_permuta: boolean;
          area_total: number | null;
          area_util: number | null;
          banheiros: number | null;
          busca_localizacao: string | null;
          caracteristicas: string[];
          codigo_interno: string | null;
          condominio: number | null;
          corretor_responsavel_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_data: Json;
          descricao: string | null;
          destaque: boolean;
          endereco_bairro: string | null;
          endereco_cep: string | null;
          endereco_cidade: string | null;
          endereco_complemento: string | null;
          endereco_logradouro: string | null;
          endereco_numero: string | null;
          endereco_uf: string | null;
          finalidade: Database["public"]["Enums"]["imovel_finalidade"];
          id: string;
          investment_tags: string[] | null;
          iptu: number | null;
          latitude: number | null;
          longitude: number | null;
          marca_dagua_ativa: boolean;
          moderacao_motivo: string | null;
          moderacao_status: string | null;
          moderado_em: string | null;
          mostrar_endereco_publico: boolean;
          origem: string;
          preco: number;
          preco_anterior: number | null;
          proprietario_user_id: string | null;
          publicado: boolean;
          publicado_em: string | null;
          quartos: number | null;
          selos: string[];
          slug: string;
          status: Database["public"]["Enums"]["imovel_status"];
          suites: number | null;
          tenant_id: string;
          tipo: Database["public"]["Enums"]["imovel_tipo"];
          titulo: string;
          updated_at: string;
          vagas: number | null;
        };
        Insert: {
          aceita_financiamento?: boolean;
          aceita_permuta?: boolean;
          area_total?: number | null;
          area_util?: number | null;
          banheiros?: number | null;
          busca_localizacao?: string | null;
          caracteristicas?: string[];
          codigo_interno?: string | null;
          condominio?: number | null;
          corretor_responsavel_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_data?: Json;
          descricao?: string | null;
          destaque?: boolean;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_complemento?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          finalidade?: Database["public"]["Enums"]["imovel_finalidade"];
          id?: string;
          investment_tags?: string[] | null;
          iptu?: number | null;
          latitude?: number | null;
          longitude?: number | null;
          marca_dagua_ativa?: boolean;
          moderacao_motivo?: string | null;
          moderacao_status?: string | null;
          moderado_em?: string | null;
          mostrar_endereco_publico?: boolean;
          origem?: string;
          preco?: number;
          preco_anterior?: number | null;
          proprietario_user_id?: string | null;
          publicado?: boolean;
          publicado_em?: string | null;
          quartos?: number | null;
          selos?: string[];
          slug: string;
          status?: Database["public"]["Enums"]["imovel_status"];
          suites?: number | null;
          tenant_id: string;
          tipo?: Database["public"]["Enums"]["imovel_tipo"];
          titulo: string;
          updated_at?: string;
          vagas?: number | null;
        };
        Update: {
          aceita_financiamento?: boolean;
          aceita_permuta?: boolean;
          area_total?: number | null;
          area_util?: number | null;
          banheiros?: number | null;
          busca_localizacao?: string | null;
          caracteristicas?: string[];
          codigo_interno?: string | null;
          condominio?: number | null;
          corretor_responsavel_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_data?: Json;
          descricao?: string | null;
          destaque?: boolean;
          endereco_bairro?: string | null;
          endereco_cep?: string | null;
          endereco_cidade?: string | null;
          endereco_complemento?: string | null;
          endereco_logradouro?: string | null;
          endereco_numero?: string | null;
          endereco_uf?: string | null;
          finalidade?: Database["public"]["Enums"]["imovel_finalidade"];
          id?: string;
          investment_tags?: string[] | null;
          iptu?: number | null;
          latitude?: number | null;
          longitude?: number | null;
          marca_dagua_ativa?: boolean;
          moderacao_motivo?: string | null;
          moderacao_status?: string | null;
          moderado_em?: string | null;
          mostrar_endereco_publico?: boolean;
          origem?: string;
          preco?: number;
          preco_anterior?: number | null;
          proprietario_user_id?: string | null;
          publicado?: boolean;
          publicado_em?: string | null;
          quartos?: number | null;
          selos?: string[];
          slug?: string;
          status?: Database["public"]["Enums"]["imovel_status"];
          suites?: number | null;
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["imovel_tipo"];
          titulo?: string;
          updated_at?: string;
          vagas?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "imoveis_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      imovel_canva_designs: {
        Row: {
          created_at: string;
          created_by: string | null;
          design_id: string;
          edit_url: string | null;
          erro_mensagem: string | null;
          id: string;
          imovel_id: string;
          media_public_url: string | null;
          status: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          design_id: string;
          edit_url?: string | null;
          erro_mensagem?: string | null;
          id?: string;
          imovel_id: string;
          media_public_url?: string | null;
          status?: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          design_id?: string;
          edit_url?: string | null;
          erro_mensagem?: string | null;
          id?: string;
          imovel_id?: string;
          media_public_url?: string | null;
          status?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "imovel_canva_designs_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_canva_designs_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      imovel_eventos: {
        Row: {
          created_at: string;
          id: string;
          imovel_id: string;
          tenant_id: string;
          tipo: string;
          user_agent: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          imovel_id: string;
          tenant_id: string;
          tipo: string;
          user_agent?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          imovel_id?: string;
          tenant_id?: string;
          tipo?: string;
          user_agent?: string | null;
        };
        Relationships: [];
      };
      imovel_fotos: {
        Row: {
          capa: boolean;
          created_at: string;
          id: string;
          imovel_id: string;
          legenda: string | null;
          ordem: number;
          storage_path: string;
          storage_path_original: string | null;
          tenant_id: string;
        };
        Insert: {
          capa?: boolean;
          created_at?: string;
          id?: string;
          imovel_id: string;
          legenda?: string | null;
          ordem?: number;
          storage_path: string;
          storage_path_original?: string | null;
          tenant_id: string;
        };
        Update: {
          capa?: boolean;
          created_at?: string;
          id?: string;
          imovel_id?: string;
          legenda?: string | null;
          ordem?: number;
          storage_path?: string;
          storage_path_original?: string | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "imovel_fotos_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_fotos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      imovel_historico: {
        Row: {
          campo: string;
          changed_by: string | null;
          created_at: string;
          id: string;
          imovel_id: string;
          tenant_id: string;
          valor_anterior: string | null;
          valor_novo: string | null;
        };
        Insert: {
          campo: string;
          changed_by?: string | null;
          created_at?: string;
          id?: string;
          imovel_id: string;
          tenant_id: string;
          valor_anterior?: string | null;
          valor_novo?: string | null;
        };
        Update: {
          campo?: string;
          changed_by?: string | null;
          created_at?: string;
          id?: string;
          imovel_id?: string;
          tenant_id?: string;
          valor_anterior?: string | null;
          valor_novo?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "imovel_historico_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_historico_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      imovel_portais: {
        Row: {
          ativo: boolean;
          created_at: string;
          external_id: string | null;
          id: string;
          imovel_id: string;
          last_sync_at: string | null;
          last_sync_message: string | null;
          last_sync_status: string | null;
          portal_slug: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          imovel_id: string;
          last_sync_at?: string | null;
          last_sync_message?: string | null;
          last_sync_status?: string | null;
          portal_slug: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          external_id?: string | null;
          id?: string;
          imovel_id?: string;
          last_sync_at?: string | null;
          last_sync_message?: string | null;
          last_sync_status?: string | null;
          portal_slug?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "imovel_portais_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_portais_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      imovel_social_posts: {
        Row: {
          created_at: string;
          created_by: string | null;
          erro_mensagem: string | null;
          external_post_id: string | null;
          id: string;
          imovel_id: string;
          legenda: string | null;
          media_public_url: string | null;
          rede: Database["public"]["Enums"]["social_post_rede"];
          status: Database["public"]["Enums"]["social_post_status"];
          template_id: string | null;
          tenant_id: string;
          tipo_post: Database["public"]["Enums"]["social_post_tipo"];
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          erro_mensagem?: string | null;
          external_post_id?: string | null;
          id?: string;
          imovel_id: string;
          legenda?: string | null;
          media_public_url?: string | null;
          rede: Database["public"]["Enums"]["social_post_rede"];
          status?: Database["public"]["Enums"]["social_post_status"];
          template_id?: string | null;
          tenant_id: string;
          tipo_post: Database["public"]["Enums"]["social_post_tipo"];
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          erro_mensagem?: string | null;
          external_post_id?: string | null;
          id?: string;
          imovel_id?: string;
          legenda?: string | null;
          media_public_url?: string | null;
          rede?: Database["public"]["Enums"]["social_post_rede"];
          status?: Database["public"]["Enums"]["social_post_status"];
          template_id?: string | null;
          tenant_id?: string;
          tipo_post?: Database["public"]["Enums"]["social_post_tipo"];
        };
        Relationships: [
          {
            foreignKeyName: "imovel_social_posts_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_social_posts_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "social_post_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "imovel_social_posts_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      impulsionamentos: {
        Row: {
          assinatura_id: string | null;
          corretor_id: string;
          created_at: string;
          data_expiracao: string;
          data_inicio: string;
          id: string;
          imovel_id: string;
          status: Database["public"]["Enums"]["impulsionamento_status"];
          tenant_id: string;
          tipo: Database["public"]["Enums"]["impulsionamento_tipo"];
          valor_pago: number | null;
        };
        Insert: {
          assinatura_id?: string | null;
          corretor_id: string;
          created_at?: string;
          data_expiracao: string;
          data_inicio?: string;
          id?: string;
          imovel_id: string;
          status?: Database["public"]["Enums"]["impulsionamento_status"];
          tenant_id: string;
          tipo?: Database["public"]["Enums"]["impulsionamento_tipo"];
          valor_pago?: number | null;
        };
        Update: {
          assinatura_id?: string | null;
          corretor_id?: string;
          created_at?: string;
          data_expiracao?: string;
          data_inicio?: string;
          id?: string;
          imovel_id?: string;
          status?: Database["public"]["Enums"]["impulsionamento_status"];
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["impulsionamento_tipo"];
          valor_pago?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "impulsionamentos_assinatura_id_fkey";
            columns: ["assinatura_id"];
            isOneToOne: false;
            referencedRelation: "assinaturas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "impulsionamentos_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "impulsionamentos_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "impulsionamentos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lancamentos_financeiros: {
        Row: {
          categoria: string | null;
          centro_custo_id: string | null;
          contrato_id: string | null;
          corretor_id: string | null;
          created_at: string;
          created_by: string | null;
          custom_data: Json;
          data_pagamento: string | null;
          data_vencimento: string;
          descricao: string;
          id: string;
          imovel_id: string | null;
          lembrete_vencimento_enviado_at: string | null;
          lembretes_atraso_enviados: number;
          observacoes: string | null;
          plano_conta_id: string | null;
          status: Database["public"]["Enums"]["financeiro_status"];
          tenant_id: string;
          tipo: Database["public"]["Enums"]["financeiro_tipo"];
          updated_at: string;
          valor: number;
        };
        Insert: {
          categoria?: string | null;
          centro_custo_id?: string | null;
          contrato_id?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_data?: Json;
          data_pagamento?: string | null;
          data_vencimento?: string;
          descricao: string;
          id?: string;
          imovel_id?: string | null;
          lembrete_vencimento_enviado_at?: string | null;
          lembretes_atraso_enviados?: number;
          observacoes?: string | null;
          plano_conta_id?: string | null;
          status?: Database["public"]["Enums"]["financeiro_status"];
          tenant_id: string;
          tipo: Database["public"]["Enums"]["financeiro_tipo"];
          updated_at?: string;
          valor?: number;
        };
        Update: {
          categoria?: string | null;
          centro_custo_id?: string | null;
          contrato_id?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          custom_data?: Json;
          data_pagamento?: string | null;
          data_vencimento?: string;
          descricao?: string;
          id?: string;
          imovel_id?: string | null;
          lembrete_vencimento_enviado_at?: string | null;
          lembretes_atraso_enviados?: number;
          observacoes?: string | null;
          plano_conta_id?: string | null;
          status?: Database["public"]["Enums"]["financeiro_status"];
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["financeiro_tipo"];
          updated_at?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "lancamentos_financeiros_centro_custo_id_fkey";
            columns: ["centro_custo_id"];
            isOneToOne: false;
            referencedRelation: "centros_custo";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lancamentos_financeiros_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lancamentos_financeiros_plano_conta_id_fkey";
            columns: ["plano_conta_id"];
            isOneToOne: false;
            referencedRelation: "plano_contas";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_cadencia_jobs: {
        Row: {
          cadencia_id: string;
          created_at: string;
          executed_at: string | null;
          id: string;
          lead_id: string;
          resultado: string | null;
          scheduled_at: string;
          status: string;
          step_id: string;
          tenant_id: string;
        };
        Insert: {
          cadencia_id: string;
          created_at?: string;
          executed_at?: string | null;
          id?: string;
          lead_id: string;
          resultado?: string | null;
          scheduled_at: string;
          status?: string;
          step_id: string;
          tenant_id: string;
        };
        Update: {
          cadencia_id?: string;
          created_at?: string;
          executed_at?: string | null;
          id?: string;
          lead_id?: string;
          resultado?: string | null;
          scheduled_at?: string;
          status?: string;
          step_id?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_cadencia_jobs_cadencia_id_fkey";
            columns: ["cadencia_id"];
            isOneToOne: false;
            referencedRelation: "lead_cadencias";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_cadencia_jobs_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_cadencia_jobs_step_id_fkey";
            columns: ["step_id"];
            isOneToOne: false;
            referencedRelation: "lead_cadencia_steps";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_cadencia_jobs_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_cadencia_steps: {
        Row: {
          assunto: string | null;
          cadencia_id: string;
          canal: string;
          created_at: string;
          delay_horas: number;
          id: string;
          ordem: number;
          template: string;
          tenant_id: string;
        };
        Insert: {
          assunto?: string | null;
          cadencia_id: string;
          canal: string;
          created_at?: string;
          delay_horas?: number;
          id?: string;
          ordem?: number;
          template: string;
          tenant_id: string;
        };
        Update: {
          assunto?: string | null;
          cadencia_id?: string;
          canal?: string;
          created_at?: string;
          delay_horas?: number;
          id?: string;
          ordem?: number;
          template?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_cadencia_steps_cadencia_id_fkey";
            columns: ["cadencia_id"];
            isOneToOne: false;
            referencedRelation: "lead_cadencias";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_cadencia_steps_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_cadencias: {
        Row: {
          ativo: boolean;
          created_at: string;
          descricao: string | null;
          id: string;
          nome: string;
          tenant_id: string;
          trigger_etapa_id: string | null;
          trigger_origem: string | null;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          id?: string;
          nome: string;
          tenant_id: string;
          trigger_etapa_id?: string | null;
          trigger_origem?: string | null;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          id?: string;
          nome?: string;
          tenant_id?: string;
          trigger_etapa_id?: string | null;
          trigger_origem?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_cadencias_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_cadencias_trigger_etapa_id_fkey";
            columns: ["trigger_etapa_id"];
            isOneToOne: false;
            referencedRelation: "lead_funil_etapas";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_funil_etapas: {
        Row: {
          categoria: string;
          cor: string | null;
          created_at: string;
          funil_id: string;
          id: string;
          is_ganho: boolean;
          is_perdido: boolean;
          nome: string;
          ordem: number;
          sla_horas: number | null;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          categoria: string;
          cor?: string | null;
          created_at?: string;
          funil_id: string;
          id?: string;
          is_ganho?: boolean;
          is_perdido?: boolean;
          nome: string;
          ordem?: number;
          sla_horas?: number | null;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          categoria?: string;
          cor?: string | null;
          created_at?: string;
          funil_id?: string;
          id?: string;
          is_ganho?: boolean;
          is_perdido?: boolean;
          nome?: string;
          ordem?: number;
          sla_horas?: number | null;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_funil_etapas_funil_id_fkey";
            columns: ["funil_id"];
            isOneToOne: false;
            referencedRelation: "lead_funis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_funil_etapas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_funis: {
        Row: {
          ativo: boolean;
          created_at: string;
          id: string;
          is_default: boolean;
          nome: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          nome: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          is_default?: boolean;
          nome?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_funis_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_imovel_matches: {
        Row: {
          created_at: string;
          id: string;
          imovel_id: string;
          lead_id: string;
          motivo: Json;
          score: number;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          imovel_id: string;
          lead_id: string;
          motivo?: Json;
          score?: number;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          imovel_id?: string;
          lead_id?: string;
          motivo?: Json;
          score?: number;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_imovel_matches_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_imovel_matches_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_imovel_matches_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_interacoes: {
        Row: {
          conteudo: string | null;
          created_at: string;
          id: string;
          lead_id: string;
          metadata: Json;
          tenant_id: string;
          tipo: Database["public"]["Enums"]["lead_interacao_tipo"];
          user_id: string | null;
        };
        Insert: {
          conteudo?: string | null;
          created_at?: string;
          id?: string;
          lead_id: string;
          metadata?: Json;
          tenant_id: string;
          tipo: Database["public"]["Enums"]["lead_interacao_tipo"];
          user_id?: string | null;
        };
        Update: {
          conteudo?: string | null;
          created_at?: string;
          id?: string;
          lead_id?: string;
          metadata?: Json;
          tenant_id?: string;
          tipo?: Database["public"]["Enums"]["lead_interacao_tipo"];
          user_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lead_interacoes_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_mensagens: {
        Row: {
          autor_nome: string | null;
          autor_tipo: string;
          autor_user_id: string | null;
          conteudo: string;
          created_at: string;
          id: string;
          lead_id: string;
          lida_em: string | null;
          tenant_id: string;
        };
        Insert: {
          autor_nome?: string | null;
          autor_tipo?: string;
          autor_user_id?: string | null;
          conteudo: string;
          created_at?: string;
          id?: string;
          lead_id: string;
          lida_em?: string | null;
          tenant_id: string;
        };
        Update: {
          autor_nome?: string | null;
          autor_tipo?: string;
          autor_user_id?: string | null;
          conteudo?: string;
          created_at?: string;
          id?: string;
          lead_id?: string;
          lida_em?: string | null;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_mensagens_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_mensagens_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_preferencias: {
        Row: {
          area_min: number | null;
          bairros: string[];
          cidades: string[];
          finalidade: string | null;
          lead_id: string;
          observacoes: string | null;
          preco_max: number | null;
          preco_min: number | null;
          quartos_min: number | null;
          tenant_id: string;
          tipos: string[];
          updated_at: string;
          vagas_min: number | null;
        };
        Insert: {
          area_min?: number | null;
          bairros?: string[];
          cidades?: string[];
          finalidade?: string | null;
          lead_id: string;
          observacoes?: string | null;
          preco_max?: number | null;
          preco_min?: number | null;
          quartos_min?: number | null;
          tenant_id: string;
          tipos?: string[];
          updated_at?: string;
          vagas_min?: number | null;
        };
        Update: {
          area_min?: number | null;
          bairros?: string[];
          cidades?: string[];
          finalidade?: string | null;
          lead_id?: string;
          observacoes?: string | null;
          preco_max?: number | null;
          preco_min?: number | null;
          quartos_min?: number | null;
          tenant_id?: string;
          tipos?: string[];
          updated_at?: string;
          vagas_min?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "lead_preferencias_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: true;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_preferencias_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_score_eventos: {
        Row: {
          created_at: string;
          evento: string;
          id: string;
          lead_id: string;
          pontos: number;
          ref: string;
          tenant_id: string;
        };
        Insert: {
          created_at?: string;
          evento: string;
          id?: string;
          lead_id: string;
          pontos: number;
          ref?: string;
          tenant_id: string;
        };
        Update: {
          created_at?: string;
          evento?: string;
          id?: string;
          lead_id?: string;
          pontos?: number;
          ref?: string;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_score_eventos_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_score_eventos_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_scoring_regras: {
        Row: {
          ativo: boolean;
          created_at: string;
          descricao: string | null;
          evento: string;
          id: string;
          pontos: number;
          tenant_id: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          evento: string;
          id?: string;
          pontos?: number;
          tenant_id: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          evento?: string;
          id?: string;
          pontos?: number;
          tenant_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "lead_scoring_regras_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      lead_tarefas: {
        Row: {
          cartorio_registro_id: string | null;
          chamado_id: string | null;
          concluida_em: string | null;
          contrato_id: string | null;
          created_at: string;
          created_by: string | null;
          descricao: string | null;
          id: string;
          lead_id: string | null;
          parceiro_id: string | null;
          prazo: string | null;
          prioridade: string;
          responsavel_user_id: string | null;
          status: string;
          tenant_id: string;
          tipo: string;
          titulo: string;
          updated_at: string;
          visita_id: string | null;
        };
        Insert: {
          cartorio_registro_id?: string | null;
          chamado_id?: string | null;
          concluida_em?: string | null;
          contrato_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          descricao?: string | null;
          id?: string;
          lead_id?: string | null;
          parceiro_id?: string | null;
          prazo?: string | null;
          prioridade?: string;
          responsavel_user_id?: string | null;
          status?: string;
          tenant_id: string;
          tipo?: string;
          titulo: string;
          updated_at?: string;
          visita_id?: string | null;
        };
        Update: {
          cartorio_registro_id?: string | null;
          chamado_id?: string | null;
          concluida_em?: string | null;
          contrato_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          descricao?: string | null;
          id?: string;
          lead_id?: string | null;
          parceiro_id?: string | null;
          prazo?: string | null;
          prioridade?: string;
          responsavel_user_id?: string | null;
          status?: string;
          tenant_id?: string;
          tipo?: string;
          titulo?: string;
          updated_at?: string;
          visita_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "lead_tarefas_cartorio_registro_id_fkey";
            columns: ["cartorio_registro_id"];
            isOneToOne: false;
            referencedRelation: "cartorio_registros";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_tarefas_chamado_id_fkey";
            columns: ["chamado_id"];
            isOneToOne: false;
            referencedRelation: "chamados";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_tarefas_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_tarefas_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_tarefas_parceiro_id_fkey";
            columns: ["parceiro_id"];
            isOneToOne: false;
            referencedRelation: "parceiros_comerciais";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "lead_tarefas_visita_id_fkey";
            columns: ["visita_id"];
            isOneToOne: false;
            referencedRelation: "visitas";
            referencedColumns: ["id"];
          },
        ];
      };
      leads: {
        Row: {
          corretor_id: string | null;
          created_at: string;
          email: string | null;
          email_hash: string | null;
          etapa_id: string | null;
          external_ref: string | null;
          fbclid: string | null;
          funil_id: string | null;
          ganho_em: string | null;
          gclid: string | null;
          id: string;
          imovel_id: string | null;
          ip: string | null;
          ip_origem: string | null;
          last_contact_at: string | null;
          mensagem: string | null;
          next_action_at: string | null;
          nome: string;
          origem: Database["public"]["Enums"]["lead_origem"];
          perdido_em: string | null;
          perdido_motivo: string | null;
          referrer: string | null;
          score: number;
          sla_due_at: string | null;
          status: Database["public"]["Enums"]["lead_status"];
          telefone: string | null;
          telefone_hash: string | null;
          tenant_id: string;
          updated_at: string;
          user_agent: string | null;
          utm_campaign: string | null;
          utm_content: string | null;
          utm_medium: string | null;
          utm_source: string | null;
          utm_term: string | null;
        };
        Insert: {
          corretor_id?: string | null;
          created_at?: string;
          email?: string | null;
          email_hash?: string | null;
          etapa_id?: string | null;
          external_ref?: string | null;
          fbclid?: string | null;
          funil_id?: string | null;
          ganho_em?: string | null;
          gclid?: string | null;
          id?: string;
          imovel_id?: string | null;
          ip?: string | null;
          ip_origem?: string | null;
          last_contact_at?: string | null;
          mensagem?: string | null;
          next_action_at?: string | null;
          nome: string;
          origem?: Database["public"]["Enums"]["lead_origem"];
          perdido_em?: string | null;
          perdido_motivo?: string | null;
          referrer?: string | null;
          score?: number;
          sla_due_at?: string | null;
          status?: Database["public"]["Enums"]["lead_status"];
          telefone?: string | null;
          telefone_hash?: string | null;
          tenant_id: string;
          updated_at?: string;
          user_agent?: string | null;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
        };
        Update: {
          corretor_id?: string | null;
          created_at?: string;
          email?: string | null;
          email_hash?: string | null;
          etapa_id?: string | null;
          external_ref?: string | null;
          fbclid?: string | null;
          funil_id?: string | null;
          ganho_em?: string | null;
          gclid?: string | null;
          id?: string;
          imovel_id?: string | null;
          ip?: string | null;
          ip_origem?: string | null;
          last_contact_at?: string | null;
          mensagem?: string | null;
          next_action_at?: string | null;
          nome?: string;
          origem?: Database["public"]["Enums"]["lead_origem"];
          perdido_em?: string | null;
          perdido_motivo?: string | null;
          referrer?: string | null;
          score?: number;
          sla_due_at?: string | null;
          status?: Database["public"]["Enums"]["lead_status"];
          telefone?: string | null;
          telefone_hash?: string | null;
          tenant_id?: string;
          updated_at?: string;
          user_agent?: string | null;
          utm_campaign?: string | null;
          utm_content?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
          utm_term?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "leads_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leads_etapa_id_fkey";
            columns: ["etapa_id"];
            isOneToOne: false;
            referencedRelation: "lead_funil_etapas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leads_funil_id_fkey";
            columns: ["funil_id"];
            isOneToOne: false;
            referencedRelation: "lead_funis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leads_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "leads_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      locacao_garantias: {
        Row: {
          ativo: boolean;
          contrato_id: string;
          created_at: string;
          dados: Json;
          id: string;
          tenant_id: string;
          tipo: string;
          updated_at: string;
          valor: number | null;
          vencimento: string | null;
        };
        Insert: {
          ativo?: boolean;
          contrato_id: string;
          created_at?: string;
          dados?: Json;
          id?: string;
          tenant_id: string;
          tipo: string;
          updated_at?: string;
          valor?: number | null;
          vencimento?: string | null;
        };
        Update: {
          ativo?: boolean;
          contrato_id?: string;
          created_at?: string;
          dados?: Json;
          id?: string;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
          valor?: number | null;
          vencimento?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "locacao_garantias_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locacao_garantias_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      locacao_ordens_servico: {
        Row: {
          aberta_em: string;
          concluida_em: string | null;
          contrato_id: string;
          created_at: string;
          custo: number | null;
          descricao: string | null;
          id: string;
          prevista_para: string | null;
          prioridade: string;
          responsavel: string | null;
          status: string;
          tenant_id: string;
          titulo: string;
          updated_at: string;
        };
        Insert: {
          aberta_em?: string;
          concluida_em?: string | null;
          contrato_id: string;
          created_at?: string;
          custo?: number | null;
          descricao?: string | null;
          id?: string;
          prevista_para?: string | null;
          prioridade?: string;
          responsavel?: string | null;
          status?: string;
          tenant_id: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          aberta_em?: string;
          concluida_em?: string | null;
          contrato_id?: string;
          created_at?: string;
          custo?: number | null;
          descricao?: string | null;
          id?: string;
          prevista_para?: string | null;
          prioridade?: string;
          responsavel?: string | null;
          status?: string;
          tenant_id?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locacao_ordens_servico_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locacao_ordens_servico_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      locacao_reajustes: {
        Row: {
          contrato_id: string;
          created_at: string;
          id: string;
          indice: string;
          observacoes: string | null;
          periodicidade_meses: number;
          proximo_reajuste: string | null;
          tenant_id: string;
          ultimo_reajuste: string | null;
          ultimo_valor: number | null;
          updated_at: string;
        };
        Insert: {
          contrato_id: string;
          created_at?: string;
          id?: string;
          indice?: string;
          observacoes?: string | null;
          periodicidade_meses?: number;
          proximo_reajuste?: string | null;
          tenant_id: string;
          ultimo_reajuste?: string | null;
          ultimo_valor?: number | null;
          updated_at?: string;
        };
        Update: {
          contrato_id?: string;
          created_at?: string;
          id?: string;
          indice?: string;
          observacoes?: string | null;
          periodicidade_meses?: number;
          proximo_reajuste?: string | null;
          tenant_id?: string;
          ultimo_reajuste?: string | null;
          ultimo_valor?: number | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locacao_reajustes_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locacao_reajustes_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      locacao_repasses: {
        Row: {
          contrato_id: string;
          created_at: string;
          data_recebimento: string | null;
          data_repasse: string | null;
          id: string;
          mes_referencia: string;
          observacoes: string | null;
          outros_descontos: number;
          status: string;
          taxa_admin_percentual: number;
          taxa_admin_valor: number;
          tenant_id: string;
          updated_at: string;
          valor_aluguel: number;
          valor_repasse: number;
        };
        Insert: {
          contrato_id: string;
          created_at?: string;
          data_recebimento?: string | null;
          data_repasse?: string | null;
          id?: string;
          mes_referencia: string;
          observacoes?: string | null;
          outros_descontos?: number;
          status?: string;
          taxa_admin_percentual?: number;
          taxa_admin_valor?: number;
          tenant_id: string;
          updated_at?: string;
          valor_aluguel?: number;
          valor_repasse?: number;
        };
        Update: {
          contrato_id?: string;
          created_at?: string;
          data_recebimento?: string | null;
          data_repasse?: string | null;
          id?: string;
          mes_referencia?: string;
          observacoes?: string | null;
          outros_descontos?: number;
          status?: string;
          taxa_admin_percentual?: number;
          taxa_admin_valor?: number;
          tenant_id?: string;
          updated_at?: string;
          valor_aluguel?: number;
          valor_repasse?: number;
        };
        Relationships: [
          {
            foreignKeyName: "locacao_repasses_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locacao_repasses_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      locacao_vistorias: {
        Row: {
          contrato_id: string;
          created_at: string;
          data: string;
          fotos_urls: string[];
          id: string;
          itens: Json;
          observacoes: string | null;
          responsavel: string | null;
          status: string;
          tenant_id: string;
          tipo: string;
          updated_at: string;
        };
        Insert: {
          contrato_id: string;
          created_at?: string;
          data: string;
          fotos_urls?: string[];
          id?: string;
          itens?: Json;
          observacoes?: string | null;
          responsavel?: string | null;
          status?: string;
          tenant_id: string;
          tipo: string;
          updated_at?: string;
        };
        Update: {
          contrato_id?: string;
          created_at?: string;
          data?: string;
          fotos_urls?: string[];
          id?: string;
          itens?: Json;
          observacoes?: string | null;
          responsavel?: string | null;
          status?: string;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "locacao_vistorias_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contratos";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "locacao_vistorias_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      meta_leadgen_events: {
        Row: {
          created_at: string;
          error: string | null;
          id: string;
          lead_id: string | null;
          leadgen_id: string;
          page_id: string;
          processed_at: string | null;
          raw_payload: Json | null;
          tenant_id: string | null;
        };
        Insert: {
          created_at?: string;
          error?: string | null;
          id?: string;
          lead_id?: string | null;
          leadgen_id: string;
          page_id: string;
          processed_at?: string | null;
          raw_payload?: Json | null;
          tenant_id?: string | null;
        };
        Update: {
          created_at?: string;
          error?: string | null;
          id?: string;
          lead_id?: string | null;
          leadgen_id?: string;
          page_id?: string;
          processed_at?: string | null;
          raw_payload?: Json | null;
          tenant_id?: string | null;
        };
        Relationships: [];
      };
      modules: {
        Row: {
          core: boolean;
          created_at: string;
          depends_on: string[];
          descricao: string | null;
          is_active: boolean;
          nome: string;
          parent_slug: string | null;
          permissions: string[];
          requires_plan: string | null;
          settings_schema: Json;
          slug: string;
          sort_order: number;
          updated_at: string;
          versao: string;
        };
        Insert: {
          core?: boolean;
          created_at?: string;
          depends_on?: string[];
          descricao?: string | null;
          is_active?: boolean;
          nome: string;
          parent_slug?: string | null;
          permissions?: string[];
          requires_plan?: string | null;
          settings_schema?: Json;
          slug: string;
          sort_order?: number;
          updated_at?: string;
          versao?: string;
        };
        Update: {
          core?: boolean;
          created_at?: string;
          depends_on?: string[];
          descricao?: string | null;
          is_active?: boolean;
          nome?: string;
          parent_slug?: string | null;
          permissions?: string[];
          requires_plan?: string | null;
          settings_schema?: Json;
          slug?: string;
          sort_order?: number;
          updated_at?: string;
          versao?: string;
        };
        Relationships: [
          {
            foreignKeyName: "modules_parent_slug_fkey";
            columns: ["parent_slug"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "modules_requires_plan_fkey";
            columns: ["requires_plan"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
        ];
      };
      newsletter_subscribers: {
        Row: {
          created_at: string | null;
          email: string;
          id: string;
          nome: string | null;
          source: string | null;
          status: string;
          tenant_id: string | null;
        };
        Insert: {
          created_at?: string | null;
          email: string;
          id?: string;
          nome?: string | null;
          source?: string | null;
          status?: string;
          tenant_id?: string | null;
        };
        Update: {
          created_at?: string | null;
          email?: string;
          id?: string;
          nome?: string | null;
          source?: string | null;
          status?: string;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "newsletter_subscribers_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      notification_prefs: {
        Row: {
          email_comissao: boolean;
          email_contrato: boolean;
          email_novo_lead: boolean;
          email_visita: boolean;
          inapp_novo_lead: boolean;
          inapp_visita: boolean;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          email_comissao?: boolean;
          email_contrato?: boolean;
          email_novo_lead?: boolean;
          email_visita?: boolean;
          inapp_novo_lead?: boolean;
          inapp_visita?: boolean;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          email_comissao?: boolean;
          email_contrato?: boolean;
          email_novo_lead?: boolean;
          email_visita?: boolean;
          inapp_novo_lead?: boolean;
          inapp_visita?: boolean;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      notifications: {
        Row: {
          created_at: string;
          id: string;
          lida_em: string | null;
          link: string | null;
          mensagem: string | null;
          metadata: Json;
          tenant_id: string;
          tipo: string;
          titulo: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          lida_em?: string | null;
          link?: string | null;
          mensagem?: string | null;
          metadata?: Json;
          tenant_id: string;
          tipo: string;
          titulo: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          lida_em?: string | null;
          link?: string | null;
          mensagem?: string | null;
          metadata?: Json;
          tenant_id?: string;
          tipo?: string;
          titulo?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "notifications_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      parceiro_etapas: {
        Row: {
          cor: string | null;
          created_at: string;
          id: string;
          nome: string;
          ordem: number;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          cor?: string | null;
          created_at?: string;
          id?: string;
          nome: string;
          ordem?: number;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          cor?: string | null;
          created_at?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parceiro_etapas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      parceiros_comerciais: {
        Row: {
          canal_contato: string | null;
          cargo: string | null;
          corretor_id: string | null;
          created_at: string;
          created_by: string | null;
          email: string | null;
          etapa_id: string | null;
          id: string;
          nome_contato: string | null;
          nome_empresa: string | null;
          observacoes: string | null;
          telefone: string | null;
          tenant_id: string;
          tipo: string;
          updated_at: string;
        };
        Insert: {
          canal_contato?: string | null;
          cargo?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          etapa_id?: string | null;
          id?: string;
          nome_contato?: string | null;
          nome_empresa?: string | null;
          observacoes?: string | null;
          telefone?: string | null;
          tenant_id: string;
          tipo?: string;
          updated_at?: string;
        };
        Update: {
          canal_contato?: string | null;
          cargo?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          email?: string | null;
          etapa_id?: string | null;
          id?: string;
          nome_contato?: string | null;
          nome_empresa?: string | null;
          observacoes?: string | null;
          telefone?: string | null;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parceiros_comerciais_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "parceiros_comerciais_etapa_id_fkey";
            columns: ["etapa_id"];
            isOneToOne: false;
            referencedRelation: "parceiro_etapas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "parceiros_comerciais_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      parcerias_convites: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          responded_at: string | null;
          status: string;
          tenant_parceiro_id: string;
          tenant_solicitante_id: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          responded_at?: string | null;
          status?: string;
          tenant_parceiro_id: string;
          tenant_solicitante_id: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          responded_at?: string | null;
          status?: string;
          tenant_parceiro_id?: string;
          tenant_solicitante_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parcerias_convites_tenant_parceiro_id_fkey";
            columns: ["tenant_parceiro_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "parcerias_convites_tenant_solicitante_id_fkey";
            columns: ["tenant_solicitante_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      parcerias_settings: {
        Row: {
          ativo: boolean;
          created_at: string;
          split_captador: number;
          split_parceiro: number;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          split_captador?: number;
          split_parceiro?: number;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          split_captador?: number;
          split_parceiro?: number;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "parcerias_settings_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      partners: {
        Row: {
          ativo: boolean | null;
          created_at: string | null;
          id: string;
          logo_url: string | null;
          nome: string;
          ordem: number | null;
          site_url: string | null;
          tenant_id: string | null;
        };
        Insert: {
          ativo?: boolean | null;
          created_at?: string | null;
          id?: string;
          logo_url?: string | null;
          nome: string;
          ordem?: number | null;
          site_url?: string | null;
          tenant_id?: string | null;
        };
        Update: {
          ativo?: boolean | null;
          created_at?: string | null;
          id?: string;
          logo_url?: string | null;
          nome?: string;
          ordem?: number | null;
          site_url?: string | null;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "partners_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      payment_events: {
        Row: {
          amount: number | null;
          created_at: string;
          currency: string;
          event_type: string;
          id: string;
          mp_notification_id: string;
          processed_at: string | null;
          raw_payload: Json;
          tenant_id: string | null;
        };
        Insert: {
          amount?: number | null;
          created_at?: string;
          currency?: string;
          event_type: string;
          id?: string;
          mp_notification_id: string;
          processed_at?: string | null;
          raw_payload: Json;
          tenant_id?: string | null;
        };
        Update: {
          amount?: number | null;
          created_at?: string;
          currency?: string;
          event_type?: string;
          id?: string;
          mp_notification_id?: string;
          processed_at?: string | null;
          raw_payload?: Json;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "payment_events_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      plan_features: {
        Row: {
          feature_slug: string;
          included: boolean;
          plano_slug: string;
        };
        Insert: {
          feature_slug: string;
          included?: boolean;
          plano_slug: string;
        };
        Update: {
          feature_slug?: string;
          included?: boolean;
          plano_slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plan_features_feature_slug_fkey";
            columns: ["feature_slug"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "plan_features_plano_slug_fkey";
            columns: ["plano_slug"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
        ];
      };
      plan_modules: {
        Row: {
          included: boolean;
          module_slug: string;
          plano_slug: string;
        };
        Insert: {
          included?: boolean;
          module_slug: string;
          plano_slug: string;
        };
        Update: {
          included?: boolean;
          module_slug?: string;
          plano_slug?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plan_modules_module_slug_fkey";
            columns: ["module_slug"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "plan_modules_plano_slug_fkey";
            columns: ["plano_slug"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
        ];
      };
      plano_contas: {
        Row: {
          ativo: boolean;
          codigo: string;
          created_at: string;
          id: string;
          nome: string;
          parent_id: string | null;
          tenant_id: string;
          tipo: string;
        };
        Insert: {
          ativo?: boolean;
          codigo: string;
          created_at?: string;
          id?: string;
          nome: string;
          parent_id?: string | null;
          tenant_id: string;
          tipo: string;
        };
        Update: {
          ativo?: boolean;
          codigo?: string;
          created_at?: string;
          id?: string;
          nome?: string;
          parent_id?: string | null;
          tenant_id?: string;
          tipo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "plano_contas_parent_id_fkey";
            columns: ["parent_id"];
            isOneToOne: false;
            referencedRelation: "plano_contas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "plano_contas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      plans: {
        Row: {
          ativo: boolean;
          created_at: string;
          id: string;
          limites: Json;
          max_corretores: number | null;
          modulos_incluidos: string[];
          mp_anual_cobranca_avulsa: boolean;
          mp_comissao_percentual: number;
          mp_preapproval_plan_id_anual: string | null;
          mp_preapproval_plan_id_mensal: string | null;
          nome: string;
          preco_anual: number | null;
          preco_mensal: number;
          slug: string;
          trial_dias: number;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          limites?: Json;
          max_corretores?: number | null;
          modulos_incluidos?: string[];
          mp_anual_cobranca_avulsa?: boolean;
          mp_comissao_percentual?: number;
          mp_preapproval_plan_id_anual?: string | null;
          mp_preapproval_plan_id_mensal?: string | null;
          nome: string;
          preco_anual?: number | null;
          preco_mensal?: number;
          slug: string;
          trial_dias?: number;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          limites?: Json;
          max_corretores?: number | null;
          modulos_incluidos?: string[];
          mp_anual_cobranca_avulsa?: boolean;
          mp_comissao_percentual?: number;
          mp_preapproval_plan_id_anual?: string | null;
          mp_preapproval_plan_id_mensal?: string | null;
          nome?: string;
          preco_anual?: number | null;
          preco_mensal?: number;
          slug?: string;
          trial_dias?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      portal_feeds: {
        Row: {
          created_at: string;
          credentials: Json;
          enabled: boolean;
          id: string;
          last_pull_ip: string | null;
          last_pull_ua: string | null;
          last_pulled_at: string | null;
          portal_slug: string;
          tenant_id: string;
          updated_at: string;
          validation_message: string | null;
          validation_status: string | null;
        };
        Insert: {
          created_at?: string;
          credentials?: Json;
          enabled?: boolean;
          id?: string;
          last_pull_ip?: string | null;
          last_pull_ua?: string | null;
          last_pulled_at?: string | null;
          portal_slug: string;
          tenant_id: string;
          updated_at?: string;
          validation_message?: string | null;
          validation_status?: string | null;
        };
        Update: {
          created_at?: string;
          credentials?: Json;
          enabled?: boolean;
          id?: string;
          last_pull_ip?: string | null;
          last_pull_ua?: string | null;
          last_pulled_at?: string | null;
          portal_slug?: string;
          tenant_id?: string;
          updated_at?: string;
          validation_message?: string | null;
          validation_status?: string | null;
        };
        Relationships: [];
      };
      profile_permissions: {
        Row: {
          can_admin: boolean;
          can_approve: boolean;
          can_create: boolean;
          can_delete: boolean;
          can_edit: boolean;
          can_export: boolean;
          can_view: boolean;
          feature_slug: string;
          profile_code: string;
        };
        Insert: {
          can_admin?: boolean;
          can_approve?: boolean;
          can_create?: boolean;
          can_delete?: boolean;
          can_edit?: boolean;
          can_export?: boolean;
          can_view?: boolean;
          feature_slug: string;
          profile_code: string;
        };
        Update: {
          can_admin?: boolean;
          can_approve?: boolean;
          can_create?: boolean;
          can_delete?: boolean;
          can_edit?: boolean;
          can_export?: boolean;
          can_view?: boolean;
          feature_slug?: string;
          profile_code?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profile_permissions_feature_slug_fkey";
            columns: ["feature_slug"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "profile_permissions_profile_code_fkey";
            columns: ["profile_code"];
            isOneToOne: false;
            referencedRelation: "user_profiles";
            referencedColumns: ["code"];
          },
        ];
      };
      profiles: {
        Row: {
          aprovado: boolean | null;
          avatar_url: string | null;
          created_at: string;
          id: string;
          imobiliaria_nome: string | null;
          mfa_exempt: boolean;
          mfa_required: boolean;
          nome: string | null;
          pagamento_metodo: string | null;
          pagamento_validado: boolean | null;
          plan_id: string | null;
          plano_pretendido: string | null;
          telefone: string | null;
          tema_preferido: string;
          tenant_id: string | null;
          tipo_usuario: string | null;
          updated_at: string;
        };
        Insert: {
          aprovado?: boolean | null;
          avatar_url?: string | null;
          created_at?: string;
          id: string;
          imobiliaria_nome?: string | null;
          mfa_exempt?: boolean;
          mfa_required?: boolean;
          nome?: string | null;
          pagamento_metodo?: string | null;
          pagamento_validado?: boolean | null;
          plan_id?: string | null;
          plano_pretendido?: string | null;
          telefone?: string | null;
          tema_preferido?: string;
          tenant_id?: string | null;
          tipo_usuario?: string | null;
          updated_at?: string;
        };
        Update: {
          aprovado?: boolean | null;
          avatar_url?: string | null;
          created_at?: string;
          id?: string;
          imobiliaria_nome?: string | null;
          mfa_exempt?: boolean;
          mfa_required?: boolean;
          nome?: string | null;
          pagamento_metodo?: string | null;
          pagamento_validado?: boolean | null;
          plan_id?: string | null;
          plano_pretendido?: string | null;
          telefone?: string | null;
          tema_preferido?: string;
          tenant_id?: string | null;
          tipo_usuario?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "profiles_plan_id_fkey";
            columns: ["plan_id"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profiles_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      proprietario_config: {
        Row: {
          denuncias_para_pausar: number;
          divisao_corretor_locacao_pct: number;
          divisao_corretor_venda_pct: number;
          faixas_preco: Json;
          id: boolean;
          limite_imoveis: number;
          max_rascunhos: number;
          min_fotos: number;
          pct_admin_aluguel: number;
          pct_primeiro_aluguel: number;
          pct_venda: number;
        };
        Insert: {
          denuncias_para_pausar?: number;
          divisao_corretor_locacao_pct?: number;
          divisao_corretor_venda_pct?: number;
          faixas_preco?: Json;
          id?: boolean;
          limite_imoveis?: number;
          max_rascunhos?: number;
          min_fotos?: number;
          pct_admin_aluguel?: number;
          pct_primeiro_aluguel?: number;
          pct_venda?: number;
        };
        Update: {
          denuncias_para_pausar?: number;
          divisao_corretor_locacao_pct?: number;
          divisao_corretor_venda_pct?: number;
          faixas_preco?: Json;
          id?: boolean;
          limite_imoveis?: number;
          max_rascunhos?: number;
          min_fotos?: number;
          pct_admin_aluguel?: number;
          pct_primeiro_aluguel?: number;
          pct_venda?: number;
        };
        Relationships: [];
      };
      proprietarios_perfil: {
        Row: {
          chave_pix: string | null;
          cpf_cifrado: string | null;
          cpf_hash: string;
          created_at: string;
          telefone: string | null;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          chave_pix?: string | null;
          cpf_cifrado?: string | null;
          cpf_hash: string;
          created_at?: string;
          telefone?: string | null;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          chave_pix?: string | null;
          cpf_cifrado?: string | null;
          cpf_hash?: string;
          created_at?: string;
          telefone?: string | null;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      roteiro_visita_etapas: {
        Row: {
          cor: string | null;
          created_at: string;
          id: string;
          nome: string;
          ordem: number;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          cor?: string | null;
          created_at?: string;
          id?: string;
          nome: string;
          ordem?: number;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          cor?: string | null;
          created_at?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "roteiro_visita_etapas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      route_aliases: {
        Row: {
          active: boolean;
          created_at: string;
          from_path: string;
          id: string;
          status_code: number;
          to_path: string;
        };
        Insert: {
          active?: boolean;
          created_at?: string;
          from_path: string;
          id?: string;
          status_code?: number;
          to_path: string;
        };
        Update: {
          active?: boolean;
          created_at?: string;
          from_path?: string;
          id?: string;
          status_code?: number;
          to_path?: string;
        };
        Relationships: [];
      };
      seo_pages: {
        Row: {
          canonical: string | null;
          description: string | null;
          id: string;
          noindex: boolean;
          og_image: string | null;
          path: string;
          title: string | null;
          updated_at: string;
        };
        Insert: {
          canonical?: string | null;
          description?: string | null;
          id?: string;
          noindex?: boolean;
          og_image?: string | null;
          path: string;
          title?: string | null;
          updated_at?: string;
        };
        Update: {
          canonical?: string | null;
          description?: string | null;
          id?: string;
          noindex?: boolean;
          og_image?: string | null;
          path?: string;
          title?: string | null;
          updated_at?: string;
        };
        Relationships: [];
      };
      services: {
        Row: {
          ativo: boolean | null;
          created_at: string | null;
          descricao: string | null;
          icone_url: string | null;
          id: string;
          ordem: number | null;
          tenant_id: string | null;
          titulo: string;
        };
        Insert: {
          ativo?: boolean | null;
          created_at?: string | null;
          descricao?: string | null;
          icone_url?: string | null;
          id?: string;
          ordem?: number | null;
          tenant_id?: string | null;
          titulo: string;
        };
        Update: {
          ativo?: boolean | null;
          created_at?: string | null;
          descricao?: string | null;
          icone_url?: string | null;
          id?: string;
          ordem?: number | null;
          tenant_id?: string | null;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "services_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      short_link_clicks: {
        Row: {
          created_at: string;
          id: string;
          ip: string | null;
          referrer: string | null;
          short_link_id: string;
          user_agent: string | null;
        };
        Insert: {
          created_at?: string;
          id?: string;
          ip?: string | null;
          referrer?: string | null;
          short_link_id: string;
          user_agent?: string | null;
        };
        Update: {
          created_at?: string;
          id?: string;
          ip?: string | null;
          referrer?: string | null;
          short_link_id?: string;
          user_agent?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "short_link_clicks_short_link_id_fkey";
            columns: ["short_link_id"];
            isOneToOne: false;
            referencedRelation: "short_links";
            referencedColumns: ["id"];
          },
        ];
      };
      short_links: {
        Row: {
          clicks_count: number;
          created_at: string;
          created_by: string | null;
          id: string;
          imovel_id: string | null;
          label: string | null;
          slug: string;
          target_url: string;
          tenant_id: string;
          utm_campaign: string | null;
          utm_medium: string | null;
          utm_source: string | null;
        };
        Insert: {
          clicks_count?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          imovel_id?: string | null;
          label?: string | null;
          slug: string;
          target_url: string;
          tenant_id: string;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Update: {
          clicks_count?: number;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          imovel_id?: string | null;
          label?: string | null;
          slug?: string;
          target_url?: string;
          tenant_id?: string;
          utm_campaign?: string | null;
          utm_medium?: string | null;
          utm_source?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "short_links_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "short_links_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      social_post_templates: {
        Row: {
          ativo: boolean;
          config: Json;
          created_at: string;
          id: string;
          nome: string;
          ordem: number;
          tipo_post: Database["public"]["Enums"]["social_post_tipo"];
        };
        Insert: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          id?: string;
          nome: string;
          ordem?: number;
          tipo_post: Database["public"]["Enums"]["social_post_tipo"];
        };
        Update: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          id?: string;
          nome?: string;
          ordem?: number;
          tipo_post?: Database["public"]["Enums"]["social_post_tipo"];
        };
        Relationships: [];
      };
      status_checks: {
        Row: {
          checked_at: string;
          id: string;
          latency_ms: number | null;
          mensagem: string | null;
          service_id: string;
          source: string;
          status: string;
        };
        Insert: {
          checked_at?: string;
          id?: string;
          latency_ms?: number | null;
          mensagem?: string | null;
          service_id: string;
          source?: string;
          status: string;
        };
        Update: {
          checked_at?: string;
          id?: string;
          latency_ms?: number | null;
          mensagem?: string | null;
          service_id?: string;
          source?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "status_checks_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "status_services";
            referencedColumns: ["id"];
          },
        ];
      };
      status_incident_services: {
        Row: {
          incident_id: string;
          service_id: string;
        };
        Insert: {
          incident_id: string;
          service_id: string;
        };
        Update: {
          incident_id?: string;
          service_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "status_incident_services_incident_id_fkey";
            columns: ["incident_id"];
            isOneToOne: false;
            referencedRelation: "status_incidents";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "status_incident_services_service_id_fkey";
            columns: ["service_id"];
            isOneToOne: false;
            referencedRelation: "status_services";
            referencedColumns: ["id"];
          },
        ];
      };
      status_incident_updates: {
        Row: {
          created_at: string;
          id: string;
          incident_id: string;
          mensagem: string;
          status: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          incident_id: string;
          mensagem: string;
          status: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          incident_id?: string;
          mensagem?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: "status_incident_updates_incident_id_fkey";
            columns: ["incident_id"];
            isOneToOne: false;
            referencedRelation: "status_incidents";
            referencedColumns: ["id"];
          },
        ];
      };
      status_incidents: {
        Row: {
          created_at: string;
          created_by: string | null;
          id: string;
          impacto: string;
          resolved_at: string | null;
          started_at: string;
          status: string;
          titulo: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          impacto: string;
          resolved_at?: string | null;
          started_at?: string;
          status: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          id?: string;
          impacto?: string;
          resolved_at?: string | null;
          started_at?: string;
          status?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      status_services: {
        Row: {
          ativo: boolean;
          created_at: string;
          descricao: string | null;
          id: string;
          link_gerenciamento: string | null;
          nome_exibicao: string;
          ordem: number;
          publico: boolean;
          slug: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          id?: string;
          link_gerenciamento?: string | null;
          nome_exibicao: string;
          ordem?: number;
          publico?: boolean;
          slug: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          descricao?: string | null;
          id?: string;
          link_gerenciamento?: string | null;
          nome_exibicao?: string;
          ordem?: number;
          publico?: boolean;
          slug?: string;
        };
        Relationships: [];
      };
      suppressed_emails: {
        Row: {
          created_at: string;
          email: string;
          id: string;
          metadata: Json | null;
          reason: string;
        };
        Insert: {
          created_at?: string;
          email: string;
          id?: string;
          metadata?: Json | null;
          reason: string;
        };
        Update: {
          created_at?: string;
          email?: string;
          id?: string;
          metadata?: Json | null;
          reason?: string;
        };
        Relationships: [];
      };
      tenant_api_keys: {
        Row: {
          ativo: boolean;
          created_at: string;
          created_by: string | null;
          expires_at: string | null;
          id: string;
          key_hash: string;
          key_prefix: string;
          last_used_at: string | null;
          nome: string;
          scopes: string[];
          tenant_id: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          key_hash: string;
          key_prefix: string;
          last_used_at?: string | null;
          nome: string;
          scopes?: string[];
          tenant_id: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          created_by?: string | null;
          expires_at?: string | null;
          id?: string;
          key_hash?: string;
          key_prefix?: string;
          last_used_at?: string | null;
          nome?: string;
          scopes?: string[];
          tenant_id?: string;
        };
        Relationships: [];
      };
      tenant_assinatura_config: {
        Row: {
          api_key: string | null;
          ativo: boolean;
          created_at: string;
          provider: string;
          tenant_id: string;
          updated_at: string;
          webhook_secret: string | null;
        };
        Insert: {
          api_key?: string | null;
          ativo?: boolean;
          created_at?: string;
          provider: string;
          tenant_id: string;
          updated_at?: string;
          webhook_secret?: string | null;
        };
        Update: {
          api_key?: string | null;
          ativo?: boolean;
          created_at?: string;
          provider?: string;
          tenant_id?: string;
          updated_at?: string;
          webhook_secret?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_assinatura_config_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_atendimento_canal_config: {
        Row: {
          ativo: boolean;
          canal: string;
          config: Json;
          id: string;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          canal: string;
          config?: Json;
          id?: string;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          canal?: string;
          config?: Json;
          id?: string;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_atendimento_canal_config_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_atendimento_config: {
        Row: {
          horario_atendimento: Json;
          last_assigned_user_id: string | null;
          mensagem_fora_horario: string | null;
          round_robin_ativo: boolean;
          sla_primeira_resposta_minutos: number;
          sla_resolucao_horas: number;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          horario_atendimento?: Json;
          last_assigned_user_id?: string | null;
          mensagem_fora_horario?: string | null;
          round_robin_ativo?: boolean;
          sla_primeira_resposta_minutos?: number;
          sla_resolucao_horas?: number;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          horario_atendimento?: Json;
          last_assigned_user_id?: string | null;
          mensagem_fora_horario?: string | null;
          round_robin_ativo?: boolean;
          sla_primeira_resposta_minutos?: number;
          sla_resolucao_horas?: number;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_atendimento_config_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_canva_connections: {
        Row: {
          access_token: string | null;
          canva_user_id: string | null;
          client_id: string | null;
          client_secret: string | null;
          connected_at: string | null;
          connected_by: string | null;
          id: string;
          refresh_token: string | null;
          tenant_id: string;
          token_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          access_token?: string | null;
          canva_user_id?: string | null;
          client_id?: string | null;
          client_secret?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          id?: string;
          refresh_token?: string | null;
          tenant_id: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          access_token?: string | null;
          canva_user_id?: string | null;
          client_id?: string | null;
          client_secret?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          id?: string;
          refresh_token?: string | null;
          tenant_id?: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_canva_connections_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_custom_fields: {
        Row: {
          chave: string;
          created_at: string;
          entidade: string;
          id: string;
          obrigatorio: boolean;
          opcoes: string[];
          ordem: number;
          rotulo: string;
          tenant_id: string;
          tipo: string;
          updated_at: string;
        };
        Insert: {
          chave: string;
          created_at?: string;
          entidade?: string;
          id?: string;
          obrigatorio?: boolean;
          opcoes?: string[];
          ordem?: number;
          rotulo: string;
          tenant_id: string;
          tipo?: string;
          updated_at?: string;
        };
        Update: {
          chave?: string;
          created_at?: string;
          entidade?: string;
          id?: string;
          obrigatorio?: boolean;
          opcoes?: string[];
          ordem?: number;
          rotulo?: string;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_custom_fields_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_docusign_connections: {
        Row: {
          access_token: string | null;
          account_id: string | null;
          account_name: string | null;
          base_uri: string | null;
          client_id: string | null;
          client_secret: string | null;
          connect_configuration_id: string | null;
          connect_secret: string | null;
          connected_at: string | null;
          connected_by: string | null;
          id: string;
          refresh_token: string | null;
          tenant_id: string;
          token_expires_at: string | null;
          updated_at: string;
        };
        Insert: {
          access_token?: string | null;
          account_id?: string | null;
          account_name?: string | null;
          base_uri?: string | null;
          client_id?: string | null;
          client_secret?: string | null;
          connect_configuration_id?: string | null;
          connect_secret?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          id?: string;
          refresh_token?: string | null;
          tenant_id: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Update: {
          access_token?: string | null;
          account_id?: string | null;
          account_name?: string | null;
          base_uri?: string | null;
          client_id?: string | null;
          client_secret?: string | null;
          connect_configuration_id?: string | null;
          connect_secret?: string | null;
          connected_at?: string | null;
          connected_by?: string | null;
          id?: string;
          refresh_token?: string | null;
          tenant_id?: string;
          token_expires_at?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_docusign_connections_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_export_log: {
        Row: {
          bytes: number;
          created_at: string;
          id: string;
          linhas: number;
          tabelas: string[];
          tenant_id: string;
          usuario_id: string;
        };
        Insert: {
          bytes?: number;
          created_at?: string;
          id?: string;
          linhas?: number;
          tabelas?: string[];
          tenant_id: string;
          usuario_id: string;
        };
        Update: {
          bytes?: number;
          created_at?: string;
          id?: string;
          linhas?: number;
          tabelas?: string[];
          tenant_id?: string;
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_export_log_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_feature_flags: {
        Row: {
          enabled: boolean;
          flag_key: string;
          tenant_id: string;
          updated_at: string;
          updated_by: string | null;
        };
        Insert: {
          enabled?: boolean;
          flag_key: string;
          tenant_id: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Update: {
          enabled?: boolean;
          flag_key?: string;
          tenant_id?: string;
          updated_at?: string;
          updated_by?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_feature_flags_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_integracoes_financeiras: {
        Row: {
          ativo: boolean;
          config: Json;
          created_at: string;
          created_by: string | null;
          id: string;
          nome_exibicao: string;
          provider: string;
          tenant_id: string;
          tipo: string;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          nome_exibicao: string;
          provider: string;
          tenant_id: string;
          tipo: string;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          nome_exibicao?: string;
          provider?: string;
          tenant_id?: string;
          tipo?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_integracoes_financeiras_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_lead_settings: {
        Row: {
          last_assigned_corretor_id: string | null;
          round_robin_enabled: boolean;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          last_assigned_corretor_id?: string | null;
          round_robin_enabled?: boolean;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          last_assigned_corretor_id?: string | null;
          round_robin_enabled?: boolean;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tenant_mercadopago_accounts: {
        Row: {
          access_token: string;
          cobranca_automatica_ativa: boolean;
          cobranca_automatica_dias_antes: number;
          connected_at: string;
          connected_by: string | null;
          expires_at: string;
          id: string;
          live_mode: boolean;
          mp_user_id: number;
          public_key: string | null;
          refresh_token: string;
          scope: string | null;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          access_token: string;
          cobranca_automatica_ativa?: boolean;
          cobranca_automatica_dias_antes?: number;
          connected_at?: string;
          connected_by?: string | null;
          expires_at: string;
          id?: string;
          live_mode?: boolean;
          mp_user_id: number;
          public_key?: string | null;
          refresh_token: string;
          scope?: string | null;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          access_token?: string;
          cobranca_automatica_ativa?: boolean;
          cobranca_automatica_dias_antes?: number;
          connected_at?: string;
          connected_by?: string | null;
          expires_at?: string;
          id?: string;
          live_mode?: boolean;
          mp_user_id?: number;
          public_key?: string | null;
          refresh_token?: string;
          scope?: string | null;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_mercadopago_accounts_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_meta_connections: {
        Row: {
          app_id: string | null;
          app_secret: string | null;
          business_id: string | null;
          catalog_id: string | null;
          connected_at: string;
          connected_by: string | null;
          id: string;
          instagram_business_account_id: string | null;
          login_config_id: string | null;
          meta_user_id: string | null;
          page_access_token: string | null;
          page_id: string | null;
          page_name: string | null;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          app_id?: string | null;
          app_secret?: string | null;
          business_id?: string | null;
          catalog_id?: string | null;
          connected_at?: string;
          connected_by?: string | null;
          id?: string;
          instagram_business_account_id?: string | null;
          login_config_id?: string | null;
          meta_user_id?: string | null;
          page_access_token?: string | null;
          page_id?: string | null;
          page_name?: string | null;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          app_id?: string | null;
          app_secret?: string | null;
          business_id?: string | null;
          catalog_id?: string | null;
          connected_at?: string;
          connected_by?: string | null;
          id?: string;
          instagram_business_account_id?: string | null;
          login_config_id?: string | null;
          meta_user_id?: string | null;
          page_access_token?: string | null;
          page_id?: string | null;
          page_name?: string | null;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_meta_connections_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: true;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_modules: {
        Row: {
          created_at: string;
          enabled: boolean;
          module_slug: string;
          settings: Json;
          tenant_id: string;
          updated_at: string;
        };
        Insert: {
          created_at?: string;
          enabled?: boolean;
          module_slug: string;
          settings?: Json;
          tenant_id: string;
          updated_at?: string;
        };
        Update: {
          created_at?: string;
          enabled?: boolean;
          module_slug?: string;
          settings?: Json;
          tenant_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_modules_module_slug_fkey";
            columns: ["module_slug"];
            isOneToOne: false;
            referencedRelation: "modules";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "tenant_modules_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_pages: {
        Row: {
          conteudo_html: string;
          created_at: string;
          id: string;
          meta_description: string | null;
          ordem: number;
          publicada: boolean;
          slug: string;
          tenant_id: string;
          titulo: string;
          updated_at: string;
        };
        Insert: {
          conteudo_html?: string;
          created_at?: string;
          id?: string;
          meta_description?: string | null;
          ordem?: number;
          publicada?: boolean;
          slug: string;
          tenant_id: string;
          titulo: string;
          updated_at?: string;
        };
        Update: {
          conteudo_html?: string;
          created_at?: string;
          id?: string;
          meta_description?: string | null;
          ordem?: number;
          publicada?: boolean;
          slug?: string;
          tenant_id?: string;
          titulo?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      tenant_site_settings: {
        Row: {
          como_funciona: Json | null;
          contato_email: string | null;
          contato_telefone: string | null;
          contato_whatsapp: string | null;
          cor_destaque: string | null;
          created_at: string;
          diferenciais: Json | null;
          endereco: string | null;
          facebook_url: string | null;
          fb_pixel_id: string | null;
          ga4_id: string | null;
          google_ads_id: string | null;
          gtm_id: string | null;
          head_custom_html: string | null;
          hero_cta_label: string | null;
          hero_formulario: boolean;
          hero_imagem_url: string | null;
          hero_subtitulo: string | null;
          hero_titulo: string | null;
          hotjar_id: string | null;
          instagram_url: string | null;
          layout: string;
          linkedin_url: string | null;
          meta_description: string | null;
          publicado: boolean;
          secoes: Json;
          sobre_html: string | null;
          tenant_id: string;
          updated_at: string;
          youtube_url: string | null;
        };
        Insert: {
          como_funciona?: Json | null;
          contato_email?: string | null;
          contato_telefone?: string | null;
          contato_whatsapp?: string | null;
          cor_destaque?: string | null;
          created_at?: string;
          diferenciais?: Json | null;
          endereco?: string | null;
          facebook_url?: string | null;
          fb_pixel_id?: string | null;
          ga4_id?: string | null;
          google_ads_id?: string | null;
          gtm_id?: string | null;
          head_custom_html?: string | null;
          hero_cta_label?: string | null;
          hero_formulario?: boolean;
          hero_imagem_url?: string | null;
          hero_subtitulo?: string | null;
          hero_titulo?: string | null;
          hotjar_id?: string | null;
          instagram_url?: string | null;
          layout?: string;
          linkedin_url?: string | null;
          meta_description?: string | null;
          publicado?: boolean;
          secoes?: Json;
          sobre_html?: string | null;
          tenant_id: string;
          updated_at?: string;
          youtube_url?: string | null;
        };
        Update: {
          como_funciona?: Json | null;
          contato_email?: string | null;
          contato_telefone?: string | null;
          contato_whatsapp?: string | null;
          cor_destaque?: string | null;
          created_at?: string;
          diferenciais?: Json | null;
          endereco?: string | null;
          facebook_url?: string | null;
          fb_pixel_id?: string | null;
          ga4_id?: string | null;
          google_ads_id?: string | null;
          gtm_id?: string | null;
          head_custom_html?: string | null;
          hero_cta_label?: string | null;
          hero_formulario?: boolean;
          hero_imagem_url?: string | null;
          hero_subtitulo?: string | null;
          hero_titulo?: string | null;
          hotjar_id?: string | null;
          instagram_url?: string | null;
          layout?: string;
          linkedin_url?: string | null;
          meta_description?: string | null;
          publicado?: boolean;
          secoes?: Json;
          sobre_html?: string | null;
          tenant_id?: string;
          updated_at?: string;
          youtube_url?: string | null;
        };
        Relationships: [];
      };
      tenant_site_widgets: {
        Row: {
          ativo: boolean;
          config: Json;
          created_at: string;
          id: string;
          ordem: number;
          posicao: string;
          tenant_id: string;
          tipo: string;
          titulo: string | null;
          updated_at: string;
        };
        Insert: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          id?: string;
          ordem?: number;
          posicao?: string;
          tenant_id: string;
          tipo: string;
          titulo?: string | null;
          updated_at?: string;
        };
        Update: {
          ativo?: boolean;
          config?: Json;
          created_at?: string;
          id?: string;
          ordem?: number;
          posicao?: string;
          tenant_id?: string;
          tipo?: string;
          titulo?: string | null;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_site_widgets_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_usage_snapshots: {
        Row: {
          contratos_ativos: number;
          created_at: string;
          id: string;
          imoveis_count: number;
          leads_count: number;
          mensagens_count: number;
          snapshot_date: string;
          tenant_id: string;
          usuarios_count: number;
        };
        Insert: {
          contratos_ativos?: number;
          created_at?: string;
          id?: string;
          imoveis_count?: number;
          leads_count?: number;
          mensagens_count?: number;
          snapshot_date?: string;
          tenant_id: string;
          usuarios_count?: number;
        };
        Update: {
          contratos_ativos?: number;
          created_at?: string;
          id?: string;
          imoveis_count?: number;
          leads_count?: number;
          mensagens_count?: number;
          snapshot_date?: string;
          tenant_id?: string;
          usuarios_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_usage_snapshots_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenant_webhooks: {
        Row: {
          ativo: boolean;
          created_at: string;
          created_by: string | null;
          eventos: string[];
          id: string;
          nome: string;
          secret: string;
          tenant_id: string;
          updated_at: string;
          url: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          created_by?: string | null;
          eventos?: string[];
          id?: string;
          nome: string;
          secret?: string;
          tenant_id: string;
          updated_at?: string;
          url: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          created_by?: string | null;
          eventos?: string[];
          id?: string;
          nome?: string;
          secret?: string;
          tenant_id?: string;
          updated_at?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tenant_webhooks_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      tenants: {
        Row: {
          cancelled_at: string | null;
          cidades_atuacao: string[] | null;
          cnpj: string | null;
          created_at: string;
          creci_juridico: string | null;
          dimob_bairro: string | null;
          dimob_cep: string | null;
          dimob_codigo_municipio: string | null;
          dimob_complemento: string | null;
          dimob_cpf_responsavel: string | null;
          dimob_logradouro: string | null;
          dimob_municipio_nome: string | null;
          dimob_nome_empresarial: string | null;
          dimob_numero: string | null;
          dimob_tom_municipios: Json;
          dimob_uf: string | null;
          downgrade_to: string | null;
          exibir_na_home: boolean;
          id: string;
          mercadopago_payment_id: string | null;
          mercadopago_preapproval_id: string | null;
          mp_comissao_percentual: number | null;
          nome: string;
          onboarding_dismissed_at: string | null;
          pagamento_pendencia_desde: string | null;
          payment_status: string;
          plan_code: string | null;
          plan_cycle: string | null;
          plan_ends_at: string | null;
          plan_expires_at: string | null;
          plan_starts_at: string | null;
          plan_status: string;
          plano_slug: string | null;
          regiao_atuacao: string | null;
          slug: string;
          status: Database["public"]["Enums"]["tenant_status"];
          taxa_admin_padrao_percentual: number | null;
          tema: Json;
          tipo_tenant: string | null;
          trial_ends_at: string | null;
          trial_grace_ends_at: string | null;
          updated_at: string;
          watermark: Json;
        };
        Insert: {
          cancelled_at?: string | null;
          cidades_atuacao?: string[] | null;
          cnpj?: string | null;
          created_at?: string;
          creci_juridico?: string | null;
          dimob_bairro?: string | null;
          dimob_cep?: string | null;
          dimob_codigo_municipio?: string | null;
          dimob_complemento?: string | null;
          dimob_cpf_responsavel?: string | null;
          dimob_logradouro?: string | null;
          dimob_municipio_nome?: string | null;
          dimob_nome_empresarial?: string | null;
          dimob_numero?: string | null;
          dimob_tom_municipios?: Json;
          dimob_uf?: string | null;
          downgrade_to?: string | null;
          exibir_na_home?: boolean;
          id?: string;
          mercadopago_payment_id?: string | null;
          mercadopago_preapproval_id?: string | null;
          mp_comissao_percentual?: number | null;
          nome: string;
          onboarding_dismissed_at?: string | null;
          pagamento_pendencia_desde?: string | null;
          payment_status?: string;
          plan_code?: string | null;
          plan_cycle?: string | null;
          plan_ends_at?: string | null;
          plan_expires_at?: string | null;
          plan_starts_at?: string | null;
          plan_status?: string;
          plano_slug?: string | null;
          regiao_atuacao?: string | null;
          slug: string;
          status?: Database["public"]["Enums"]["tenant_status"];
          taxa_admin_padrao_percentual?: number | null;
          tema?: Json;
          tipo_tenant?: string | null;
          trial_ends_at?: string | null;
          trial_grace_ends_at?: string | null;
          updated_at?: string;
          watermark?: Json;
        };
        Update: {
          cancelled_at?: string | null;
          cidades_atuacao?: string[] | null;
          cnpj?: string | null;
          created_at?: string;
          creci_juridico?: string | null;
          dimob_bairro?: string | null;
          dimob_cep?: string | null;
          dimob_codigo_municipio?: string | null;
          dimob_complemento?: string | null;
          dimob_cpf_responsavel?: string | null;
          dimob_logradouro?: string | null;
          dimob_municipio_nome?: string | null;
          dimob_nome_empresarial?: string | null;
          dimob_numero?: string | null;
          dimob_tom_municipios?: Json;
          dimob_uf?: string | null;
          downgrade_to?: string | null;
          exibir_na_home?: boolean;
          id?: string;
          mercadopago_payment_id?: string | null;
          mercadopago_preapproval_id?: string | null;
          mp_comissao_percentual?: number | null;
          nome?: string;
          onboarding_dismissed_at?: string | null;
          pagamento_pendencia_desde?: string | null;
          payment_status?: string;
          plan_code?: string | null;
          plan_cycle?: string | null;
          plan_ends_at?: string | null;
          plan_expires_at?: string | null;
          plan_starts_at?: string | null;
          plan_status?: string;
          plano_slug?: string | null;
          regiao_atuacao?: string | null;
          slug?: string;
          status?: Database["public"]["Enums"]["tenant_status"];
          taxa_admin_padrao_percentual?: number | null;
          tema?: Json;
          tipo_tenant?: string | null;
          trial_ends_at?: string | null;
          trial_grace_ends_at?: string | null;
          updated_at?: string;
          watermark?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "tenants_downgrade_to_fkey";
            columns: ["downgrade_to"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "tenants_plan_code_fkey";
            columns: ["plan_code"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
          {
            foreignKeyName: "tenants_plano_slug_fkey";
            columns: ["plano_slug"];
            isOneToOne: false;
            referencedRelation: "plans";
            referencedColumns: ["slug"];
          },
        ];
      };
      termos_versoes: {
        Row: {
          hash_texto: string;
          id: string;
          texto: string | null;
          tipo: string;
          versao: number;
          vigente_desde: string;
        };
        Insert: {
          hash_texto: string;
          id?: string;
          texto?: string | null;
          tipo: string;
          versao: number;
          vigente_desde?: string;
        };
        Update: {
          hash_texto?: string;
          id?: string;
          texto?: string | null;
          tipo?: string;
          versao?: number;
          vigente_desde?: string;
        };
        Relationships: [];
      };
      testimonials: {
        Row: {
          ativo: boolean | null;
          cargo: string | null;
          created_at: string | null;
          depoimento: string;
          empresa: string | null;
          foto_url: string | null;
          id: string;
          nome: string;
          ordem: number | null;
          tenant_id: string | null;
        };
        Insert: {
          ativo?: boolean | null;
          cargo?: string | null;
          created_at?: string | null;
          depoimento: string;
          empresa?: string | null;
          foto_url?: string | null;
          id?: string;
          nome: string;
          ordem?: number | null;
          tenant_id?: string | null;
        };
        Update: {
          ativo?: boolean | null;
          cargo?: string | null;
          created_at?: string | null;
          depoimento?: string;
          empresa?: string | null;
          foto_url?: string | null;
          id?: string;
          nome?: string;
          ordem?: number | null;
          tenant_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "testimonials_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      user_profiles: {
        Row: {
          code: string;
          created_at: string;
          is_active: boolean;
          name: string;
        };
        Insert: {
          code: string;
          created_at?: string;
          is_active?: boolean;
          name: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          is_active?: boolean;
          name?: string;
        };
        Relationships: [];
      };
      user_roles: {
        Row: {
          created_at: string;
          id: string;
          role: Database["public"]["Enums"]["app_role"];
          tenant_id: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          role: Database["public"]["Enums"]["app_role"];
          tenant_id?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          role?: Database["public"]["Enums"]["app_role"];
          tenant_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "user_roles_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      user_sessions: {
        Row: {
          created_at: string;
          device_name: string | null;
          device_type: string | null;
          id: string;
          ip_address: unknown;
          last_active_at: string;
          revoked_at: string | null;
          tenant_id: string | null;
          token_hash: string;
          user_agent: string | null;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          device_name?: string | null;
          device_type?: string | null;
          id?: string;
          ip_address?: unknown;
          last_active_at?: string;
          revoked_at?: string | null;
          tenant_id?: string | null;
          token_hash: string;
          user_agent?: string | null;
          user_id: string;
        };
        Update: {
          created_at?: string;
          device_name?: string | null;
          device_type?: string | null;
          id?: string;
          ip_address?: unknown;
          last_active_at?: string;
          revoked_at?: string | null;
          tenant_id?: string | null;
          token_hash?: string;
          user_agent?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      visitas: {
        Row: {
          checkin_at: string | null;
          checkin_token: string | null;
          corretor_id: string | null;
          created_at: string;
          created_by: string | null;
          data_hora: string;
          duracao_min: number;
          id: string;
          imovel_id: string;
          lead_id: string | null;
          lembrete_enviado_at: string | null;
          nps_comentario: string | null;
          nps_enviado_at: string | null;
          nps_respondido_at: string | null;
          nps_score: number | null;
          observacoes: string | null;
          roteiro_etapa_id: string | null;
          status: Database["public"]["Enums"]["visita_status"];
          tenant_id: string;
          updated_at: string;
          visitante_email: string | null;
          visitante_nome: string | null;
          visitante_telefone: string | null;
        };
        Insert: {
          checkin_at?: string | null;
          checkin_token?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_hora: string;
          duracao_min?: number;
          id?: string;
          imovel_id: string;
          lead_id?: string | null;
          lembrete_enviado_at?: string | null;
          nps_comentario?: string | null;
          nps_enviado_at?: string | null;
          nps_respondido_at?: string | null;
          nps_score?: number | null;
          observacoes?: string | null;
          roteiro_etapa_id?: string | null;
          status?: Database["public"]["Enums"]["visita_status"];
          tenant_id: string;
          updated_at?: string;
          visitante_email?: string | null;
          visitante_nome?: string | null;
          visitante_telefone?: string | null;
        };
        Update: {
          checkin_at?: string | null;
          checkin_token?: string | null;
          corretor_id?: string | null;
          created_at?: string;
          created_by?: string | null;
          data_hora?: string;
          duracao_min?: number;
          id?: string;
          imovel_id?: string;
          lead_id?: string | null;
          lembrete_enviado_at?: string | null;
          nps_comentario?: string | null;
          nps_enviado_at?: string | null;
          nps_respondido_at?: string | null;
          nps_score?: number | null;
          observacoes?: string | null;
          roteiro_etapa_id?: string | null;
          status?: Database["public"]["Enums"]["visita_status"];
          tenant_id?: string;
          updated_at?: string;
          visitante_email?: string | null;
          visitante_nome?: string | null;
          visitante_telefone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "visitas_corretor_id_fkey";
            columns: ["corretor_id"];
            isOneToOne: false;
            referencedRelation: "corretores";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitas_imovel_id_fkey";
            columns: ["imovel_id"];
            isOneToOne: false;
            referencedRelation: "imoveis";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitas_lead_id_fkey";
            columns: ["lead_id"];
            isOneToOne: false;
            referencedRelation: "leads";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitas_roteiro_etapa_id_fkey";
            columns: ["roteiro_etapa_id"];
            isOneToOne: false;
            referencedRelation: "roteiro_visita_etapas";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visitas_tenant_id_fkey";
            columns: ["tenant_id"];
            isOneToOne: false;
            referencedRelation: "tenants";
            referencedColumns: ["id"];
          },
        ];
      };
      vitrine_parceiros: {
        Row: {
          ativo: boolean;
          created_at: string;
          id: string;
          ordem: number;
          ref_id: string;
          tipo: string;
        };
        Insert: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          ordem?: number;
          ref_id: string;
          tipo: string;
        };
        Update: {
          ativo?: boolean;
          created_at?: string;
          id?: string;
          ordem?: number;
          ref_id?: string;
          tipo?: string;
        };
        Relationships: [];
      };
      webhook_deliveries: {
        Row: {
          created_at: string;
          delivered_at: string | null;
          evento: string;
          id: string;
          last_error: string | null;
          payload: Json;
          response_body: string | null;
          response_status: number | null;
          status: string;
          tenant_id: string;
          tentativas: number;
          webhook_id: string;
        };
        Insert: {
          created_at?: string;
          delivered_at?: string | null;
          evento: string;
          id?: string;
          last_error?: string | null;
          payload: Json;
          response_body?: string | null;
          response_status?: number | null;
          status?: string;
          tenant_id: string;
          tentativas?: number;
          webhook_id: string;
        };
        Update: {
          created_at?: string;
          delivered_at?: string | null;
          evento?: string;
          id?: string;
          last_error?: string | null;
          payload?: Json;
          response_body?: string | null;
          response_status?: number | null;
          status?: string;
          tenant_id?: string;
          tentativas?: number;
          webhook_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "webhook_deliveries_webhook_id_fkey";
            columns: ["webhook_id"];
            isOneToOne: false;
            referencedRelation: "tenant_webhooks";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _aplicar_cadencia_lead: {
        Args: { _cadencia: string; _lead: string };
        Returns: number;
      };
      _imovel_foto_escrita_ok: {
        Args: { p_imovel_id: string };
        Returns: boolean;
      };
      _proprietario_e_dono_imovel: {
        Args: { p_imovel_id: string };
        Returns: boolean;
      };
      _proprietario_imovel_do_path: {
        Args: { p_name: string };
        Returns: string;
      };
      _proprietario_imovel_editavel: {
        Args: { p_imovel_id: string };
        Returns: boolean;
      };
      _proprietario_sem_tenant: { Args: { p_uid: string }; Returns: undefined };
      _proprietario_uid_confirmado: { Args: never; Returns: string };
      _proprietario_validar_campos: {
        Args: { p_dados: Json };
        Returns: undefined;
      };
      _recalcular_scores: { Args: { _tenant: string }; Returns: number };
      _uuid_seguro: { Args: { p: string }; Returns: string };
      aplicar_cadencia_lead: {
        Args: { _cadencia: string; _lead: string };
        Returns: number;
      };
      assign_lead_round_robin: { Args: { _tenant_id: string }; Returns: string };
      auth_tenant_id: { Args: never; Returns: string };
      become_proprietario: { Args: never; Returns: string };
      broker_pode_editar_locacao: {
        Args: { p_contrato_id: string; p_tenant_id: string };
        Returns: boolean;
      };
      cadastrar_cpf_proprietario: {
        Args: { p_cpf: string; p_telefone: string };
        Returns: Json;
      };
      compute_lead_matches: { Args: { _lead_id: string }; Returns: number };
      concluir_tarefa_cadencia: {
        Args: { _job: string; _resultado?: string };
        Returns: undefined;
      };
      contrato_situacao_criacao: {
        Args: { _tenant_id: string };
        Returns: {
          situacao_modulo_contratos: boolean;
          situacao_status: string;
          situacao_trial_ends_at: string;
        }[];
      };
      corretor_do_usuario_no_tenant: {
        Args: { p_corretor_id: string; p_tenant_id: string };
        Returns: boolean;
      };
      cpf_dv_valido: { Args: { p: string }; Returns: boolean };
      criar_imovel_e_locacao: {
        Args: {
          p_contrato?: Json;
          p_garantia?: Json;
          p_imovel?: Json;
          p_imovel_id?: string;
          p_parcelas?: Json;
          p_partes?: Json;
          p_tenant_id?: string;
        };
        Returns: Json;
      };
      cron_expire_trials: {
        Args: never;
        Returns: {
          action: string;
          tenant_id: string;
        }[];
      };
      cron_snapshot_tenant_usage: { Args: never; Returns: number };
      current_tenant_id: { Args: { _user_id: string }; Returns: string };
      definir_checklist_padrao: {
        Args: { _template: string };
        Returns: undefined;
      };
      delete_email: {
        Args: { message_id: number; queue_name: string };
        Returns: boolean;
      };
      enqueue_email: {
        Args: { payload: Json; queue_name: string };
        Returns: number;
      };
      enqueue_webhook: {
        Args: { _evento: string; _payload: Json; _tenant_id: string };
        Returns: undefined;
      };
      excluir_imovel_se_sem_locacao: {
        Args: { p_imovel_id: string };
        Returns: Json;
      };
      garantir_funil_padrao: { Args: { _tenant: string }; Returns: string };
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _user_id: string;
        };
        Returns: boolean;
      };
      has_role_in_tenant: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"];
          _tenant_id: string;
          _user_id: string;
        };
        Returns: boolean;
      };
      imob365_unaccent: { Args: { "": string }; Returns: string };
      is_member_of_tenant: {
        Args: { _tenant_id: string; _user_id: string };
        Returns: boolean;
      };
      is_super_admin_safe: { Args: never; Returns: boolean };
      mascarar_documento_cliente: { Args: { p: string }; Returns: string };
      mascarar_primeiro_nome: { Args: { p_nome: string }; Returns: string };
      mascarar_telefone_fim: { Args: { p_telefone: string }; Returns: string };
      move_to_dlq: {
        Args: {
          dlq_name: string;
          message_id: number;
          payload: Json;
          source_queue: string;
        };
        Returns: number;
      };
      proprietario_aplicar_moderacao: {
        Args: { p_imovel_id: string; p_motivo?: string; p_status: string };
        Returns: undefined;
      };
      proprietario_atualizar_perfil: {
        Args: { p_chave_pix: string; p_telefone: string };
        Returns: Json;
      };
      proprietario_denunciar_imovel: {
        Args: { p_imovel_id: string; p_motivo: string };
        Returns: Json;
      };
      proprietario_enviar_para_analise: {
        Args: { p_aceite_imovel_versao_id: string; p_imovel_id: string };
        Returns: Json;
      };
      proprietario_meu_perfil: { Args: never; Returns: Json };
      proprietario_pausar: { Args: { p_imovel_id: string }; Returns: undefined };
      proprietario_registrar_aceite_imovel: {
        Args: { p_imovel_id: string };
        Returns: string;
      };
      proprietario_salvar_rascunho: {
        Args: { p_dados?: Json; p_imovel_id?: string };
        Returns: string;
      };
      proprietario_uid_autorizado: { Args: never; Returns: string };
      provision_trial_business: {
        Args: {
          p_imob_nome?: string;
          p_nome: string;
          p_tipo: string;
          p_user_id: string;
        };
        Returns: Json;
      };
      public_buscar_chamado: {
        Args: { _email: string; _numero: string };
        Returns: Json;
      };
      public_create_chamado: {
        Args: {
          _categoria?: string;
          _corretor_slug?: string;
          _email: string;
          _imovel_id?: string;
          _mensagem: string;
          _nome: string;
          _telefone: string;
        };
        Returns: Json;
      };
      public_create_lead: {
        Args: {
          _email: string;
          _imovel_id: string;
          _mensagem: string;
          _nome: string;
          _telefone: string;
        };
        Returns: string;
      };
      public_create_tenant_lead: {
        Args: {
          _email: string;
          _mensagem: string;
          _nome: string;
          _telefone: string;
          _tenant_slug: string;
        };
        Returns: string;
      };
      public_historico_preco: {
        Args: { _imovel_id: string };
        Returns: {
          created_at: string;
          valor_anterior: string;
          valor_novo: string;
        }[];
      };
      public_meu_contrato_locacao: {
        Args: { p_contrato_id: string };
        Returns: Json;
      };
      public_meu_papel_locacao: {
        Args: { p_contrato_id: string };
        Returns: string;
      };
      public_meus_contratos: {
        Args: never;
        Returns: {
          data_fim: string;
          data_inicio: string;
          etapa_atual: string;
          id: string;
          imovel_id: string;
          imovel_slug: string;
          imovel_titulo: string;
          numero: string;
          papel: Database["public"]["Enums"]["parte_papel"];
          status: Database["public"]["Enums"]["contrato_status"];
          tenant_nome: string;
          tipo: Database["public"]["Enums"]["contrato_tipo"];
          valor: number;
        }[];
      };
      public_meus_contratos_locacao: {
        Args: never;
        Returns: {
          data_fim: string;
          data_inicio: string;
          etapa_atual: string;
          id: string;
          imovel_slug: string;
          imovel_titulo: string;
          numero: string;
          papel: Database["public"]["Enums"]["parte_papel"];
          status: Database["public"]["Enums"]["contrato_status"];
          tenant_nome: string;
          valor: number;
        }[];
      };
      public_minhas_interacoes_imoveis: { Args: never; Returns: Json };
      public_minhas_visitas: {
        Args: never;
        Returns: {
          checkin_token: string;
          data_hora: string;
          id: string;
          imovel_endereco: string;
          imovel_id: string;
          imovel_slug: string;
          imovel_titulo: string;
          nps_score: number;
          observacoes: string;
          status: Database["public"]["Enums"]["visita_status"];
          tenant_nome: string;
          visitante_nome: string;
          visitante_telefone: string;
        }[];
      };
      public_record_imovel_evento: {
        Args: { _imovel_id: string; _tipo: string };
        Returns: undefined;
      };
      public_solicitar_visita: {
        Args: {
          _data_hora: string;
          _email: string;
          _imovel_id: string;
          _mensagem: string;
          _nome: string;
          _telefone: string;
        };
        Returns: string;
      };
      public_visita_checkin: { Args: { _token: string }; Returns: Json };
      public_visita_nps: {
        Args: { _comentario: string; _score: number; _token: string };
        Returns: undefined;
      };
      read_email_batch: {
        Args: { batch_size: number; queue_name: string; vt: number };
        Returns: {
          message: Json;
          msg_id: number;
          read_ct: number;
        }[];
      };
      recalcular_scores_tenant: { Args: { _tenant: string }; Returns: number };
      registrar_aceite_termos: {
        Args: {
          p_imovel_id?: string;
          p_ip?: unknown;
          p_tipo: string;
          p_user_agent?: string;
          p_versao: number;
        };
        Returns: string;
      };
      registrar_evento_lead: {
        Args: { _evento: string; _lead: string; _ref?: string };
        Returns: undefined;
      };
      relatorio_metricas_imoveis: {
        Args: never;
        Returns: {
          favoritos: number;
          imovel_id: string;
          views: number;
          whatsapp_clicks: number;
        }[];
      };
      set_tenant_optional_modules: {
        Args: {
          _module_slugs: string[];
          _plano_slug: string;
          _tenant_id: string;
        };
        Returns: undefined;
      };
      show_limit: { Args: never; Returns: number };
      show_trgm: { Args: { "": string }; Returns: string[] };
      tenant_modules_quota: {
        Args: { _plano_slug_override?: string; _tenant_id: string };
        Returns: {
          quota: number;
          used: number;
        }[];
      };
      tenant0_id: { Args: never; Returns: string };
      termos_vigentes: {
        Args: { p_tipo: string };
        Returns: {
          hash_texto: string;
          texto: string;
          tipo: string;
          versao: number;
          vigente_desde: string;
        }[];
      };
      unaccent: { Args: { "": string }; Returns: string };
    };
    Enums: {
      app_role: "super_admin" | "admin" | "broker" | "juridico" | "financeiro" | "atendente";
      chamado_canal: "web_chat" | "web_formulario" | "email" | "whatsapp" | "manual";
      chamado_categoria:
        | "problema_plataforma"
        | "duvida_comercial"
        | "reclamacao_anuncio"
        | "financeiro_cobranca"
        | "outro";
      chamado_prioridade: "baixa" | "media" | "alta" | "urgente";
      chamado_responsavel_tipo: "imob365" | "tenant";
      chamado_solicitante_tipo: "tenant_member" | "cliente_final" | "anonimo";
      chamado_status: "novo" | "em_atendimento" | "aguardando_cliente" | "resolvido" | "fechado";
      comissao_status: "a_pagar" | "paga" | "cancelada";
      contrato_parcela_tipo: "sinal" | "entrada" | "parcela" | "quitacao";
      contrato_status: "rascunho" | "ativo" | "encerrado" | "cancelado" | "rescindido";
      contrato_tipo:
        | "venda"
        | "locacao"
        | "permuta"
        | "outro"
        | "parceria"
        | "administracao"
        | "prestacao_servico"
        | "exclusividade"
        | "captacao";
      financeiro_status: "pendente" | "pago" | "atrasado" | "cancelado";
      financeiro_tipo: "receita" | "despesa";
      imovel_finalidade: "venda" | "aluguel" | "temporada";
      imovel_status: "rascunho" | "ativo" | "inativo" | "vendido" | "alugado" | "reservado";
      imovel_tipo:
        | "apartamento"
        | "casa"
        | "casa_condominio"
        | "sobrado"
        | "cobertura"
        | "flat"
        | "kitnet"
        | "terreno"
        | "sitio"
        | "chacara"
        | "fazenda"
        | "comercial_sala"
        | "comercial_loja"
        | "comercial_galpao"
        | "comercial_predio"
        | "outro";
      impulsionamento_status: "ativo" | "expirado" | "cancelado";
      impulsionamento_tipo: "destaque" | "super_destaque" | "topo_busca";
      lead_interacao_tipo:
        | "nota"
        | "ligacao"
        | "whatsapp"
        | "email"
        | "visita"
        | "mudanca_etapa"
        | "atribuicao";
      lead_origem:
        | "site"
        | "whatsapp"
        | "portal"
        | "indicacao"
        | "manual"
        | "outro"
        | "api"
        | "captacao_automatica"
        | "captacao_manual"
        | "meta_leads"
        | "landing_page";
      lead_status: "novo" | "contato" | "visita" | "proposta" | "ganho" | "perdido";
      parte_papel:
        | "comprador"
        | "vendedor"
        | "locador"
        | "locatario"
        | "fiador"
        | "procurador"
        | "outro"
        | "testemunha"
        | "corretor"
        | "advogado"
        | "administrador";
      social_post_rede: "facebook" | "instagram";
      social_post_status: "pendente" | "publicado" | "erro";
      social_post_tipo: "post" | "story";
      subscription_status: "ativa" | "inadimplente" | "cancelada" | "trial";
      tenant_status: "trial" | "active" | "suspended" | "cancelled";
      visita_status: "agendada" | "confirmada" | "realizada" | "cancelada" | "nao_compareceu";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] & DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      app_role: ["super_admin", "admin", "broker", "juridico", "financeiro", "atendente"],
      chamado_canal: ["web_chat", "web_formulario", "email", "whatsapp", "manual"],
      chamado_categoria: [
        "problema_plataforma",
        "duvida_comercial",
        "reclamacao_anuncio",
        "financeiro_cobranca",
        "outro",
      ],
      chamado_prioridade: ["baixa", "media", "alta", "urgente"],
      chamado_responsavel_tipo: ["imob365", "tenant"],
      chamado_solicitante_tipo: ["tenant_member", "cliente_final", "anonimo"],
      chamado_status: ["novo", "em_atendimento", "aguardando_cliente", "resolvido", "fechado"],
      comissao_status: ["a_pagar", "paga", "cancelada"],
      contrato_parcela_tipo: ["sinal", "entrada", "parcela", "quitacao"],
      contrato_status: ["rascunho", "ativo", "encerrado", "cancelado", "rescindido"],
      contrato_tipo: [
        "venda",
        "locacao",
        "permuta",
        "outro",
        "parceria",
        "administracao",
        "prestacao_servico",
        "exclusividade",
        "captacao",
      ],
      financeiro_status: ["pendente", "pago", "atrasado", "cancelado"],
      financeiro_tipo: ["receita", "despesa"],
      imovel_finalidade: ["venda", "aluguel", "temporada"],
      imovel_status: ["rascunho", "ativo", "inativo", "vendido", "alugado", "reservado"],
      imovel_tipo: [
        "apartamento",
        "casa",
        "casa_condominio",
        "sobrado",
        "cobertura",
        "flat",
        "kitnet",
        "terreno",
        "sitio",
        "chacara",
        "fazenda",
        "comercial_sala",
        "comercial_loja",
        "comercial_galpao",
        "comercial_predio",
        "outro",
      ],
      impulsionamento_status: ["ativo", "expirado", "cancelado"],
      impulsionamento_tipo: ["destaque", "super_destaque", "topo_busca"],
      lead_interacao_tipo: [
        "nota",
        "ligacao",
        "whatsapp",
        "email",
        "visita",
        "mudanca_etapa",
        "atribuicao",
      ],
      lead_origem: [
        "site",
        "whatsapp",
        "portal",
        "indicacao",
        "manual",
        "outro",
        "api",
        "captacao_automatica",
        "captacao_manual",
        "meta_leads",
        "landing_page",
      ],
      lead_status: ["novo", "contato", "visita", "proposta", "ganho", "perdido"],
      parte_papel: [
        "comprador",
        "vendedor",
        "locador",
        "locatario",
        "fiador",
        "procurador",
        "outro",
        "testemunha",
        "corretor",
        "advogado",
        "administrador",
      ],
      social_post_rede: ["facebook", "instagram"],
      social_post_status: ["pendente", "publicado", "erro"],
      social_post_tipo: ["post", "story"],
      subscription_status: ["ativa", "inadimplente", "cancelada", "trial"],
      tenant_status: ["trial", "active", "suspended", "cancelled"],
      visita_status: ["agendada", "confirmada", "realizada", "cancelada", "nao_compareceu"],
    },
  },
} as const;

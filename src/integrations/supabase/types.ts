export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "14.5"
  }
  public: {
    Tables: {
      ai_provider_logs: {
        Row: {
          duration_ms: number | null
          endpoint: string
          error_message: string | null
          error_type: string | null
          extra: Json | null
          http_status: number | null
          id: string
          ip: string | null
          model: string | null
          occurred_at: string
          provider: string
          status: string
          trace_id: string
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          duration_ms?: number | null
          endpoint: string
          error_message?: string | null
          error_type?: string | null
          extra?: Json | null
          http_status?: number | null
          id?: string
          ip?: string | null
          model?: string | null
          occurred_at?: string
          provider: string
          status: string
          trace_id: string
          user_id?: string | null
        }
        Update: {
          duration_ms?: number | null
          endpoint?: string
          error_message?: string | null
          error_type?: string | null
          extra?: Json | null
          http_status?: number | null
          id?: string
          ip?: string | null
          model?: string | null
          occurred_at?: string
          provider?: string
          status?: string
          trace_id?: string
          user_id?: string | null
        }
        Relationships: []
      }
      art_comments: {
        Row: {
          art_version_id: string
          author_id: string | null
          author_name: string | null
          author_type: string
          comment: string
          created_at: string
          id: string
          marker_x: number | null
          marker_y: number | null
        }
        ComputedFields: never
        Insert: {
          art_version_id: string
          author_id?: string | null
          author_name?: string | null
          author_type: string
          comment: string
          created_at?: string
          id?: string
          marker_x?: number | null
          marker_y?: number | null
        }
        Update: {
          art_version_id?: string
          author_id?: string | null
          author_name?: string | null
          author_type?: string
          comment?: string
          created_at?: string
          id?: string
          marker_x?: number | null
          marker_y?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "art_comments_art_version_id_fkey"
            columns: ["art_version_id"]
            isOneToOne: false
            referencedRelation: "art_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      art_proofs: {
        Row: {
          client_feedback: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          id: string
          mime_type: string | null
          note: string | null
          order_id: string | null
          responded_at: string | null
          status: Database["public"]["Enums"]["art_proof_status"]
          storage_path: string
          title: string
          token: string
          updated_at: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          client_feedback?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mime_type?: string | null
          note?: string | null
          order_id?: string | null
          responded_at?: string | null
          status?: Database["public"]["Enums"]["art_proof_status"]
          storage_path: string
          title: string
          token?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Update: {
          client_feedback?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          id?: string
          mime_type?: string | null
          note?: string | null
          order_id?: string | null
          responded_at?: string | null
          status?: Database["public"]["Enums"]["art_proof_status"]
          storage_path?: string
          title?: string
          token?: string
          updated_at?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "art_proofs_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "art_proofs_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      art_versions: {
        Row: {
          client_comment: string | null
          created_at: string
          created_by: string | null
          file_name: string
          id: string
          link_id: string
          mime_type: string | null
          notes: string | null
          order_id: string
          reviewed_at: string | null
          size_bytes: number | null
          status: string
          storage_path: string
          title: string | null
          version_number: number
        }
        ComputedFields: never
        Insert: {
          client_comment?: string | null
          created_at?: string
          created_by?: string | null
          file_name: string
          id?: string
          link_id: string
          mime_type?: string | null
          notes?: string | null
          order_id: string
          reviewed_at?: string | null
          size_bytes?: number | null
          status?: string
          storage_path: string
          title?: string | null
          version_number: number
        }
        Update: {
          client_comment?: string | null
          created_at?: string
          created_by?: string | null
          file_name?: string
          id?: string
          link_id?: string
          mime_type?: string | null
          notes?: string | null
          order_id?: string
          reviewed_at?: string | null
          size_bytes?: number | null
          status?: string
          storage_path?: string
          title?: string | null
          version_number?: number
        }
        Relationships: [
          {
            foreignKeyName: "art_versions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "briefing_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "art_versions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      briefing_files: {
        Row: {
          briefing_id: string | null
          category: string
          created_at: string
          file_name: string
          id: string
          link_id: string
          mime_type: string | null
          order_id: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
          uploaded_by_client: boolean
        }
        ComputedFields: never
        Insert: {
          briefing_id?: string | null
          category?: string
          created_at?: string
          file_name: string
          id?: string
          link_id: string
          mime_type?: string | null
          order_id?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
          uploaded_by_client?: boolean
        }
        Update: {
          briefing_id?: string | null
          category?: string
          created_at?: string
          file_name?: string
          id?: string
          link_id?: string
          mime_type?: string | null
          order_id?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
          uploaded_by_client?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "briefing_files_briefing_id_fkey"
            columns: ["briefing_id"]
            isOneToOne: false
            referencedRelation: "client_briefings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefing_files_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "briefing_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefing_files_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      briefing_links: {
        Row: {
          active: boolean
          created_at: string
          created_by: string | null
          expires_at: string | null
          id: string
          last_accessed_at: string | null
          order_id: string | null
          quote_id: string | null
          token: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          order_id?: string | null
          quote_id?: string | null
          token?: string
        }
        Update: {
          active?: boolean
          created_at?: string
          created_by?: string | null
          expires_at?: string | null
          id?: string
          last_accessed_at?: string | null
          order_id?: string | null
          quote_id?: string | null
          token?: string
        }
        Relationships: [
          {
            foreignKeyName: "briefing_links_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "briefing_links_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closures: {
        Row: {
          by_method: NonNullable<Json>
          closed_at: string
          closure_date: string
          counted_cash: number | null
          created_at: string
          created_by: string | null
          difference: number | null
          entries_count: number
          expected_cash: number
          id: string
          initial_amount: number
          notes: string | null
          opened_at: string | null
          operator: string | null
          total_in: number
          total_out: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          by_method?: NonNullable<Json>
          closed_at?: string
          closure_date?: string
          counted_cash?: number | null
          created_at?: string
          created_by?: string | null
          difference?: number | null
          entries_count?: number
          expected_cash?: number
          id?: string
          initial_amount?: number
          notes?: string | null
          opened_at?: string | null
          operator?: string | null
          total_in?: number
          total_out?: number
          updated_at?: string
        }
        Update: {
          by_method?: NonNullable<Json>
          closed_at?: string
          closure_date?: string
          counted_cash?: number | null
          created_at?: string
          created_by?: string | null
          difference?: number | null
          entries_count?: number
          expected_cash?: number
          id?: string
          initial_amount?: number
          notes?: string | null
          opened_at?: string | null
          operator?: string | null
          total_in?: number
          total_out?: number
          updated_at?: string
        }
        Relationships: []
      }
      cash_entries: {
        Row: {
          amount: number
          category: string | null
          client_id: string | null
          created_at: string
          created_by: string | null
          description: string
          entry_date: string
          id: string
          notes: string | null
          order_id: string | null
          payment_method: string | null
          receivable_id: string | null
          type: Database["public"]["Enums"]["cash_type"]
        }
        ComputedFields: never
        Insert: {
          amount: number
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description: string
          entry_date?: string
          id?: string
          notes?: string | null
          order_id?: string | null
          payment_method?: string | null
          receivable_id?: string | null
          type: Database["public"]["Enums"]["cash_type"]
        }
        Update: {
          amount?: number
          category?: string | null
          client_id?: string | null
          created_at?: string
          created_by?: string | null
          description?: string
          entry_date?: string
          id?: string
          notes?: string | null
          order_id?: string | null
          payment_method?: string | null
          receivable_id?: string | null
          type?: Database["public"]["Enums"]["cash_type"]
        }
        Relationships: [
          {
            foreignKeyName: "cash_entries_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_entries_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      client_briefings: {
        Row: {
          answers: NonNullable<Json>
          client_name: string
          desired_deadline: string | null
          id: string
          link_id: string
          observations: string | null
          order_id: string | null
          product_type: string
          quantity: number | null
          quote_id: string | null
          submitted_at: string
          updated_at: string
          whatsapp: string
        }
        ComputedFields: never
        Insert: {
          answers?: NonNullable<Json>
          client_name: string
          desired_deadline?: string | null
          id?: string
          link_id: string
          observations?: string | null
          order_id?: string | null
          product_type: string
          quantity?: number | null
          quote_id?: string | null
          submitted_at?: string
          updated_at?: string
          whatsapp: string
        }
        Update: {
          answers?: NonNullable<Json>
          client_name?: string
          desired_deadline?: string | null
          id?: string
          link_id?: string
          observations?: string | null
          order_id?: string | null
          product_type?: string
          quantity?: number | null
          quote_id?: string | null
          submitted_at?: string
          updated_at?: string
          whatsapp?: string
        }
        Relationships: [
          {
            foreignKeyName: "client_briefings_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: true
            referencedRelation: "briefing_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_briefings_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "client_briefings_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      clients: {
        Row: {
          active: boolean
          address: string | null
          archived_at: string | null
          city: string | null
          created_at: string
          created_by: string | null
          district: string | null
          document: string | null
          email: string | null
          id: string
          name: string
          notes: string | null
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          address?: string | null
          archived_at?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          district?: string | null
          document?: string | null
          email?: string | null
          id?: string
          name: string
          notes?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          active?: boolean
          address?: string | null
          archived_at?: string | null
          city?: string | null
          created_at?: string
          created_by?: string | null
          district?: string | null
          document?: string | null
          email?: string | null
          id?: string
          name?: string
          notes?: string | null
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      company_settings: {
        Row: {
          address: string | null
          bento_description: string | null
          bento_kicker: string | null
          bento_title: string | null
          brand_accent: string | null
          brand_background: string | null
          brand_primary: string | null
          brand_secondary: string | null
          contact_description: string | null
          contact_title: string | null
          default_deadline_days: number | null
          default_order_text: string | null
          default_quote_text: string | null
          document: string | null
          executor_signature: string | null
          hero_cta_primary: string | null
          hero_cta_secondary: string | null
          hero_subtitle: string | null
          hero_title: string | null
          how_it_works_title: string | null
          id: string
          instagram: string | null
          logo_url: string | null
          name: string
          pix_key: string | null
          show_prices: boolean
          updated_at: string
          whatsapp: string | null
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          bento_description?: string | null
          bento_kicker?: string | null
          bento_title?: string | null
          brand_accent?: string | null
          brand_background?: string | null
          brand_primary?: string | null
          brand_secondary?: string | null
          contact_description?: string | null
          contact_title?: string | null
          default_deadline_days?: number | null
          default_order_text?: string | null
          default_quote_text?: string | null
          document?: string | null
          executor_signature?: string | null
          hero_cta_primary?: string | null
          hero_cta_secondary?: string | null
          hero_subtitle?: string | null
          hero_title?: string | null
          how_it_works_title?: string | null
          id?: string
          instagram?: string | null
          logo_url?: string | null
          name?: string
          pix_key?: string | null
          show_prices?: boolean
          updated_at?: string
          whatsapp?: string | null
        }
        Update: {
          address?: string | null
          bento_description?: string | null
          bento_kicker?: string | null
          bento_title?: string | null
          brand_accent?: string | null
          brand_background?: string | null
          brand_primary?: string | null
          brand_secondary?: string | null
          contact_description?: string | null
          contact_title?: string | null
          default_deadline_days?: number | null
          default_order_text?: string | null
          default_quote_text?: string | null
          document?: string | null
          executor_signature?: string | null
          hero_cta_primary?: string | null
          hero_cta_secondary?: string | null
          hero_subtitle?: string | null
          hero_title?: string | null
          how_it_works_title?: string | null
          id?: string
          instagram?: string | null
          logo_url?: string | null
          name?: string
          pix_key?: string | null
          show_prices?: boolean
          updated_at?: string
          whatsapp?: string | null
        }
        Relationships: []
      }
      ella_knowledge: {
        Row: {
          content: string
          created_at: string
          created_by: string | null
          id: string
          scope: Database["public"]["Enums"]["ella_scope"]
          tags: string[]
          title: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          content: string
          created_at?: string
          created_by?: string | null
          id?: string
          scope?: Database["public"]["Enums"]["ella_scope"]
          tags?: string[]
          title: string
          updated_at?: string
        }
        Update: {
          content?: string
          created_at?: string
          created_by?: string | null
          id?: string
          scope?: Database["public"]["Enums"]["ella_scope"]
          tags?: string[]
          title?: string
          updated_at?: string
        }
        Relationships: []
      }
      ella_sandbox_runs: {
        Row: {
          answer: string | null
          base_prompt_name: string | null
          created_at: string
          created_by: string | null
          duration_ms: number | null
          error_message: string | null
          error_type: string | null
          id: string
          inputs: NonNullable<Json>
          knowledge_total: number
          knowledge_used: NonNullable<Json>
          model: string
          provider: string
          question: string
          scope: string
          stack_trace: string | null
          status: string
          steps: NonNullable<Json>
          system_prompt: string | null
          temperature: number | null
          trace_id: string | null
        }
        ComputedFields: never
        Insert: {
          answer?: string | null
          base_prompt_name?: string | null
          created_at?: string
          created_by?: string | null
          duration_ms?: number | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          inputs?: NonNullable<Json>
          knowledge_total?: number
          knowledge_used?: NonNullable<Json>
          model: string
          provider: string
          question: string
          scope: string
          stack_trace?: string | null
          status?: string
          steps?: NonNullable<Json>
          system_prompt?: string | null
          temperature?: number | null
          trace_id?: string | null
        }
        Update: {
          answer?: string | null
          base_prompt_name?: string | null
          created_at?: string
          created_by?: string | null
          duration_ms?: number | null
          error_message?: string | null
          error_type?: string | null
          id?: string
          inputs?: NonNullable<Json>
          knowledge_total?: number
          knowledge_used?: NonNullable<Json>
          model?: string
          provider?: string
          question?: string
          scope?: string
          stack_trace?: string | null
          status?: string
          steps?: NonNullable<Json>
          system_prompt?: string | null
          temperature?: number | null
          trace_id?: string | null
        }
        Relationships: []
      }
      order_files: {
        Row: {
          client_id: string | null
          created_at: string
          file_name: string
          id: string
          mime_type: string | null
          order_id: string | null
          quote_id: string | null
          size_bytes: number | null
          storage_path: string
          uploaded_by: string | null
        }
        ComputedFields: never
        Insert: {
          client_id?: string | null
          created_at?: string
          file_name: string
          id?: string
          mime_type?: string | null
          order_id?: string | null
          quote_id?: string | null
          size_bytes?: number | null
          storage_path: string
          uploaded_by?: string | null
        }
        Update: {
          client_id?: string | null
          created_at?: string
          file_name?: string
          id?: string
          mime_type?: string | null
          order_id?: string | null
          quote_id?: string | null
          size_bytes?: number | null
          storage_path?: string
          uploaded_by?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "order_files_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_files_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_files_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
        ]
      }
      order_items: {
        Row: {
          created_at: string
          description: string
          id: string
          order_id: string
          quantity: number
          service_id: string | null
          subtotal: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          order_id: string
          quantity?: number
          service_id?: string | null
          subtotal?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          order_id?: string
          quantity?: number
          service_id?: string | null
          subtotal?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "order_items_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "order_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          assigned_to: string | null
          assignee_id: string | null
          assignee_name: string | null
          attendant_id: string | null
          client_id: string
          client_notes: string | null
          created_at: string
          created_by: string | null
          current_activity: string | null
          deadline: string | null
          description: string | null
          finishing: string | null
          id: string
          internal_notes: string | null
          last_progress_at: string | null
          material: string | null
          measurements: string | null
          number: number
          paid: number
          payment_method: string | null
          payment_status: Database["public"]["Enums"]["payment_status"]
          performed_on: string | null
          production_status: Database["public"]["Enums"]["production_status"]
          progress: number
          quote_id: string | null
          service_contract_id: string | null
          service_segment: string
          technical_data: NonNullable<Json>
          title: string | null
          total: number
          updated_at: string
          urgent: boolean
        }
        ComputedFields: never
        Insert: {
          assigned_to?: string | null
          assignee_id?: string | null
          assignee_name?: string | null
          attendant_id?: string | null
          client_id: string
          client_notes?: string | null
          created_at?: string
          created_by?: string | null
          current_activity?: string | null
          deadline?: string | null
          description?: string | null
          finishing?: string | null
          id?: string
          internal_notes?: string | null
          last_progress_at?: string | null
          material?: string | null
          measurements?: string | null
          number?: number
          paid?: number
          payment_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          performed_on?: string | null
          production_status?: Database["public"]["Enums"]["production_status"]
          progress?: number
          quote_id?: string | null
          service_contract_id?: string | null
          service_segment?: string
          technical_data?: NonNullable<Json>
          title?: string | null
          total?: number
          updated_at?: string
          urgent?: boolean
        }
        Update: {
          assigned_to?: string | null
          assignee_id?: string | null
          assignee_name?: string | null
          attendant_id?: string | null
          client_id?: string
          client_notes?: string | null
          created_at?: string
          created_by?: string | null
          current_activity?: string | null
          deadline?: string | null
          description?: string | null
          finishing?: string | null
          id?: string
          internal_notes?: string | null
          last_progress_at?: string | null
          material?: string | null
          measurements?: string | null
          number?: number
          paid?: number
          payment_method?: string | null
          payment_status?: Database["public"]["Enums"]["payment_status"]
          performed_on?: string | null
          production_status?: Database["public"]["Enums"]["production_status"]
          progress?: number
          quote_id?: string | null
          service_contract_id?: string | null
          service_segment?: string
          technical_data?: NonNullable<Json>
          title?: string | null
          total?: number
          updated_at?: string
          urgent?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "orders_assigned_to_fkey"
            columns: ["assigned_to"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_service_contract_id_fkey"
            columns: ["service_contract_id"]
            isOneToOne: false
            referencedRelation: "service_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      production_updates: {
        Row: {
          activity: string | null
          author_id: string | null
          author_name: string | null
          created_at: string
          id: string
          note: string | null
          order_id: string
          progress: number
          status: Database["public"]["Enums"]["production_status"] | null
        }
        ComputedFields: never
        Insert: {
          activity?: string | null
          author_id?: string | null
          author_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          order_id: string
          progress?: number
          status?: Database["public"]["Enums"]["production_status"] | null
        }
        Update: {
          activity?: string | null
          author_id?: string | null
          author_name?: string | null
          created_at?: string
          id?: string
          note?: string | null
          order_id?: string
          progress?: number
          status?: Database["public"]["Enums"]["production_status"] | null
        }
        Relationships: [
          {
            foreignKeyName: "production_updates_author_id_fkey"
            columns: ["author_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "production_updates_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          email: string | null
          full_name: string | null
          id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id: string
          updated_at?: string
        }
        Update: {
          created_at?: string
          email?: string | null
          full_name?: string | null
          id?: string
          updated_at?: string
        }
        Relationships: []
      }
      quote_items: {
        Row: {
          created_at: string
          description: string
          id: string
          quantity: number
          quote_id: string
          service_id: string | null
          subtotal: number
          unit_price: number
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          description: string
          id?: string
          quantity?: number
          quote_id: string
          service_id?: string | null
          subtotal?: number
          unit_price?: number
        }
        Update: {
          created_at?: string
          description?: string
          id?: string
          quantity?: number
          quote_id?: string
          service_id?: string | null
          subtotal?: number
          unit_price?: number
        }
        Relationships: [
          {
            foreignKeyName: "quote_items_quote_id_fkey"
            columns: ["quote_id"]
            isOneToOne: false
            referencedRelation: "quotes"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "quote_items_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      quotes: {
        Row: {
          client_id: string
          created_at: string
          created_by: string | null
          description: string | null
          discount: number
          id: string
          notes: string | null
          number: number
          status: Database["public"]["Enums"]["quote_status"]
          total: number
          updated_at: string
          validity_date: string | null
        }
        ComputedFields: never
        Insert: {
          client_id: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount?: number
          id?: string
          notes?: string | null
          number?: number
          status?: Database["public"]["Enums"]["quote_status"]
          total?: number
          updated_at?: string
          validity_date?: string | null
        }
        Update: {
          client_id?: string
          created_at?: string
          created_by?: string | null
          description?: string | null
          discount?: number
          id?: string
          notes?: string | null
          number?: number
          status?: Database["public"]["Enums"]["quote_status"]
          total?: number
          updated_at?: string
          validity_date?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "quotes_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
        ]
      }
      receivables: {
        Row: {
          amount: number
          client_id: string
          competence_month: string | null
          created_at: string
          due_date: string | null
          id: string
          notes: string | null
          order_id: string | null
          paid_at: string | null
          payment_method: string | null
          service_contract_id: string | null
          status: Database["public"]["Enums"]["receivable_status"]
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          client_id: string
          competence_month?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          order_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          service_contract_id?: string | null
          status?: Database["public"]["Enums"]["receivable_status"]
          updated_at?: string
        }
        Update: {
          amount?: number
          client_id?: string
          competence_month?: string | null
          created_at?: string
          due_date?: string | null
          id?: string
          notes?: string | null
          order_id?: string | null
          paid_at?: string | null
          payment_method?: string | null
          service_contract_id?: string | null
          status?: Database["public"]["Enums"]["receivable_status"]
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "receivables_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "receivables_service_contract_id_fkey"
            columns: ["service_contract_id"]
            isOneToOne: false
            referencedRelation: "service_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      reminders: {
        Row: {
          created_at: string
          done: boolean
          due_at: string
          id: string
          notes: string | null
          related_client_id: string | null
          related_order_id: string | null
          title: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          done?: boolean
          due_at: string
          id?: string
          notes?: string | null
          related_client_id?: string | null
          related_order_id?: string | null
          title: string
          updated_at?: string
          user_id: string
        }
        Update: {
          created_at?: string
          done?: boolean
          due_at?: string
          id?: string
          notes?: string | null
          related_client_id?: string | null
          related_order_id?: string | null
          title?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reminders_related_client_id_fkey"
            columns: ["related_client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reminders_related_order_id_fkey"
            columns: ["related_order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      service_contract_approval_links: {
        Row: {
          consumed_at: string | null
          created_at: string
          expires_at: string
          id: string
          token_hash: string
          version_id: string
        }
        ComputedFields: never
        Insert: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          token_hash: string
          version_id: string
        }
        Update: {
          consumed_at?: string | null
          created_at?: string
          expires_at?: string
          id?: string
          token_hash?: string
          version_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_contract_approval_links_version_id_fkey"
            columns: ["version_id"]
            isOneToOne: true
            referencedRelation: "service_contract_versions"
            referencedColumns: ["id"]
          },
        ]
      }
      service_contract_templates: {
        Row: {
          active: boolean
          body_template: string
          confidentiality_clause: string
          created_at: string
          created_by: string | null
          id: string
          name: string
          service_id: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          body_template: string
          confidentiality_clause?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name: string
          service_id: string
          updated_at?: string
        }
        Update: {
          active?: boolean
          body_template?: string
          confidentiality_clause?: string
          created_at?: string
          created_by?: string | null
          id?: string
          name?: string
          service_id?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "service_contract_templates_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: true
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
        ]
      }
      service_contract_versions: {
        Row: {
          amount: number
          approval_name: string | null
          billing_mode: string
          content_snapshot: string
          contract_id: string
          created_at: string
          id: string
          responded_at: string | null
          response_reason: string | null
          sent_at: string
          status: string
          version: number
        }
        ComputedFields: never
        Insert: {
          amount: number
          approval_name?: string | null
          billing_mode: string
          content_snapshot: string
          contract_id: string
          created_at?: string
          id?: string
          responded_at?: string | null
          response_reason?: string | null
          sent_at?: string
          status?: string
          version: number
        }
        Update: {
          amount?: number
          approval_name?: string | null
          billing_mode?: string
          content_snapshot?: string
          contract_id?: string
          created_at?: string
          id?: string
          responded_at?: string | null
          response_reason?: string | null
          sent_at?: string
          status?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_contract_versions_contract_id_fkey"
            columns: ["contract_id"]
            isOneToOne: false
            referencedRelation: "service_contracts"
            referencedColumns: ["id"]
          },
        ]
      }
      service_contracts: {
        Row: {
          amount: number
          approval_name: string | null
          billing_mode: string
          client_id: string
          contract_text: string
          created_at: string
          created_by: string | null
          due_day: number | null
          end_date: string | null
          id: string
          notes: string | null
          number: number
          responded_at: string | null
          response_reason: string | null
          scope: string
          sent_at: string | null
          service_id: string
          start_date: string | null
          status: string
          template_id: string | null
          title: string
          updated_at: string
          version: number
        }
        ComputedFields: never
        Insert: {
          amount?: number
          approval_name?: string | null
          billing_mode?: string
          client_id: string
          contract_text?: string
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          end_date?: string | null
          id?: string
          notes?: string | null
          number?: number
          responded_at?: string | null
          response_reason?: string | null
          scope?: string
          sent_at?: string | null
          service_id: string
          start_date?: string | null
          status?: string
          template_id?: string | null
          title: string
          updated_at?: string
          version?: number
        }
        Update: {
          amount?: number
          approval_name?: string | null
          billing_mode?: string
          client_id?: string
          contract_text?: string
          created_at?: string
          created_by?: string | null
          due_day?: number | null
          end_date?: string | null
          id?: string
          notes?: string | null
          number?: number
          responded_at?: string | null
          response_reason?: string | null
          scope?: string
          sent_at?: string | null
          service_id?: string
          start_date?: string | null
          status?: string
          template_id?: string | null
          title?: string
          updated_at?: string
          version?: number
        }
        Relationships: [
          {
            foreignKeyName: "service_contracts_client_id_fkey"
            columns: ["client_id"]
            isOneToOne: false
            referencedRelation: "clients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_contracts_service_id_fkey"
            columns: ["service_id"]
            isOneToOne: false
            referencedRelation: "services"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "service_contracts_template_id_fkey"
            columns: ["template_id"]
            isOneToOne: false
            referencedRelation: "service_contract_templates"
            referencedColumns: ["id"]
          },
        ]
      }
      services: {
        Row: {
          active: boolean
          badge: string | null
          base_price: number
          billing_type: string
          category: string
          created_at: string
          default_deadline_days: number | null
          description: string | null
          id: string
          image_url: string | null
          min_quantity: number | null
          name: string
          rating: number | null
          reviews_count: number
          short_description: string | null
          slug: string | null
          specs: string[] | null
          unit: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          badge?: string | null
          base_price?: number
          billing_type?: string
          category: string
          created_at?: string
          default_deadline_days?: number | null
          description?: string | null
          id?: string
          image_url?: string | null
          min_quantity?: number | null
          name: string
          rating?: number | null
          reviews_count?: number
          short_description?: string | null
          slug?: string | null
          specs?: string[] | null
          unit?: string | null
          updated_at?: string
        }
        Update: {
          active?: boolean
          badge?: string | null
          base_price?: number
          billing_type?: string
          category?: string
          created_at?: string
          default_deadline_days?: number | null
          description?: string | null
          id?: string
          image_url?: string | null
          min_quantity?: number | null
          name?: string
          rating?: number | null
          reviews_count?: number
          short_description?: string | null
          slug?: string | null
          specs?: string[] | null
          unit?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          created_at: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      delete_or_archive_client: {
        Args: { p_client_id: string; p_force_cascade?: boolean }
        Returns: Json
      }
      generate_monthly_contract_receivables: {
        Args: { p_month: number; p_year: number }
        Returns: Json
      }
      get_public_briefing: { Args: { _token: string }; Returns: Json }
      get_public_service_contract: {
        Args: { p_token_hash: string }
        Returns: Json
      }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      is_admin: { Args: { _user_id: string }; Returns: boolean }
      is_valid_briefing_token: { Args: { _token: string }; Returns: boolean }
      replace_order_items: {
        Args: { _items: Json; _order_id: string }
        Returns: undefined
      }
      respond_to_public_service_contract: {
        Args: {
          p_approval_name: string
          p_decision: string
          p_reason?: string
          p_token_hash: string
        }
        Returns: boolean
      }
      review_public_art: {
        Args: {
          _comment?: string
          _decision: string
          _marker_x?: number
          _marker_y?: number
          _token: string
          _version_id: string
        }
        Returns: undefined
      }
      submit_public_briefing: {
        Args: { _files?: Json; _payload: Json; _token: string }
        Returns: string
      }
    }
    Enums: {
      app_role: "administrador" | "atendente" | "producao" | "financeiro"
      art_proof_status: "pendente" | "aprovado" | "reprovado"
      cash_type: "entrada" | "saida"
      ella_scope: "admin" | "public" | "both"
      payment_status:
        | "nao_pago"
        | "sinal_pago"
        | "pago_parcial"
        | "pago_completo"
        | "em_atraso"
      production_status:
        | "orcamento"
        | "aguardando_aprovacao"
        | "aguardando_arte"
        | "arte_em_criacao"
        | "aguardando_pagamento"
        | "aprovado"
        | "em_producao"
        | "pausado"
        | "pronto_para_retirada"
        | "entregue"
        | "cancelado"
      quote_status: "em_analise" | "enviado" | "aprovado" | "recusado"
      receivable_status: "pendente" | "pago" | "vencido" | "cancelado"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["administrador", "atendente", "producao", "financeiro"],
      art_proof_status: ["pendente", "aprovado", "reprovado"],
      cash_type: ["entrada", "saida"],
      ella_scope: ["admin", "public", "both"],
      payment_status: [
        "nao_pago",
        "sinal_pago",
        "pago_parcial",
        "pago_completo",
        "em_atraso",
      ],
      production_status: [
        "orcamento",
        "aguardando_aprovacao",
        "aguardando_arte",
        "arte_em_criacao",
        "aguardando_pagamento",
        "aprovado",
        "em_producao",
        "pausado",
        "pronto_para_retirada",
        "entregue",
        "cancelado",
      ],
      quote_status: ["em_analise", "enviado", "aprovado", "recusado"],
      receivable_status: ["pendente", "pago", "vencido", "cancelado"],
    },
  },
} as const

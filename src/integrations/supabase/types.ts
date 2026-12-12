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
    PostgrestVersion: "14.18"
  }
  public: {
    Tables: {
      availability_blocks: {
        Row: {
          check_in: string
          check_out: string
          id: string
          reservation_id: string
          room_id: string
        }
        ComputedFields: never
        Insert: {
          check_in: string
          check_out: string
          id?: string
          reservation_id: string
          room_id: string
        }
        Update: {
          check_in?: string
          check_out?: string
          id?: string
          reservation_id?: string
          room_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "availability_blocks_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "availability_blocks_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_movements: {
        Row: {
          amount: number
          cash_register_id: string
          created_at: string
          description: string | null
          id: string
          movement_type: string
          operator_id: string | null
          order_id: string | null
          payment_method: string | null
          transaction_id: string | null
          user_id: string
          voided_at: string | null
        }
        ComputedFields: never
        Insert: {
          amount: number
          cash_register_id: string
          created_at?: string
          description?: string | null
          id?: string
          movement_type: string
          operator_id?: string | null
          order_id?: string | null
          payment_method?: string | null
          transaction_id?: string | null
          user_id: string
          voided_at?: string | null
        }
        Update: {
          amount?: number
          cash_register_id?: string
          created_at?: string
          description?: string | null
          id?: string
          movement_type?: string
          operator_id?: string | null
          order_id?: string | null
          payment_method?: string | null
          transaction_id?: string | null
          user_id?: string
          voided_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "cash_movements_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_register_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_registers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "cash_movements_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: false
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_registers: {
        Row: {
          closed_at: string | null
          closing_amount: number | null
          closing_history: NonNullable<Json>
          closing_report: Json | null
          correction_audit: NonNullable<Json>
          created_at: string
          expected_amount: number | null
          id: string
          notes: string | null
          opened_at: string
          opening_amount: number
          operator_id: string | null
          operator_name: string
          reopened_at: string | null
          reopened_by: string | null
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          closed_at?: string | null
          closing_amount?: number | null
          closing_history?: NonNullable<Json>
          closing_report?: Json | null
          correction_audit?: NonNullable<Json>
          created_at?: string
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_amount?: number
          operator_id?: string | null
          operator_name?: string
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          closed_at?: string | null
          closing_amount?: number | null
          closing_history?: NonNullable<Json>
          closing_report?: Json | null
          correction_audit?: NonNullable<Json>
          created_at?: string
          expected_amount?: number | null
          id?: string
          notes?: string | null
          opened_at?: string
          opening_amount?: number
          operator_id?: string | null
          operator_name?: string
          reopened_at?: string | null
          reopened_by?: string | null
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      external_fnrh_links: {
        Row: {
          active: boolean
          created_at: string
          id: string
          token: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          id?: string
          token?: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          id?: string
          token?: string
          user_id?: string
        }
        Relationships: []
      }
      external_fnrh_submissions: {
        Row: {
          created_at: string
          id: string
          link_id: string
          payload: NonNullable<Json>
          receipt: string
          reservation_id: string | null
          resolved_at: string | null
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          link_id: string
          payload: NonNullable<Json>
          receipt: string
          reservation_id?: string | null
          resolved_at?: string | null
          status?: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          link_id?: string
          payload?: NonNullable<Json>
          receipt?: string
          reservation_id?: string | null
          resolved_at?: string | null
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "external_fnrh_submissions_link_id_fkey"
            columns: ["link_id"]
            isOneToOne: false
            referencedRelation: "external_fnrh_links"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "external_fnrh_submissions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_config: {
        Row: {
          certificate_name: string | null
          certificate_path: string | null
          cnpj: string
          endpoint: string
          environment: string
          issuer: string
          legal_name: string
          municipal_registration: string
          service_code: string
          tax_regime: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          certificate_name?: string | null
          certificate_path?: string | null
          cnpj?: string
          endpoint?: string
          environment?: string
          issuer?: string
          legal_name?: string
          municipal_registration?: string
          service_code?: string
          tax_regime?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          certificate_name?: string | null
          certificate_path?: string | null
          cnpj?: string
          endpoint?: string
          environment?: string
          issuer?: string
          legal_name?: string
          municipal_registration?: string
          service_code?: string
          tax_regime?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      fiscal_documents: {
        Row: {
          amount: number
          authorized_at: string | null
          created_at: string
          created_by: string
          id: string
          invoice_number: string | null
          issuer_snapshot: NonNullable<Json>
          last_error: string | null
          observations: string
          payload: NonNullable<Json>
          pdf_url: string | null
          protocol: string | null
          reservation_id: string
          status: string
          updated_at: string
          user_id: string
          verification_code: string | null
          xml_url: string | null
        }
        ComputedFields: never
        Insert: {
          amount?: number
          authorized_at?: string | null
          created_at?: string
          created_by: string
          id?: string
          invoice_number?: string | null
          issuer_snapshot?: NonNullable<Json>
          last_error?: string | null
          observations?: string
          payload?: NonNullable<Json>
          pdf_url?: string | null
          protocol?: string | null
          reservation_id: string
          status?: string
          updated_at?: string
          user_id: string
          verification_code?: string | null
          xml_url?: string | null
        }
        Update: {
          amount?: number
          authorized_at?: string | null
          created_at?: string
          created_by?: string
          id?: string
          invoice_number?: string | null
          issuer_snapshot?: NonNullable<Json>
          last_error?: string | null
          observations?: string
          payload?: NonNullable<Json>
          pdf_url?: string | null
          protocol?: string | null
          reservation_id?: string
          status?: string
          updated_at?: string
          user_id?: string
          verification_code?: string | null
          xml_url?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_documents_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: true
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      fiscal_events: {
        Row: {
          action: string
          actor_id: string
          created_at: string
          document_id: string
          id: string
          message: string | null
          snapshot: NonNullable<Json>
          status: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          action: string
          actor_id: string
          created_at?: string
          document_id: string
          id?: string
          message?: string | null
          snapshot?: NonNullable<Json>
          status: string
          user_id: string
        }
        Update: {
          action?: string
          actor_id?: string
          created_at?: string
          document_id?: string
          id?: string
          message?: string | null
          snapshot?: NonNullable<Json>
          status?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fiscal_events_document_id_fkey"
            columns: ["document_id"]
            isOneToOne: false
            referencedRelation: "fiscal_documents"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_bills: {
        Row: {
          amount: number
          business_unit: string
          category: string
          counterparty: string
          created_at: string
          description: string
          due_date: string
          id: string
          kind: string
          notes: string
          paid_amount: number | null
          paid_at: string | null
          payment_method: string | null
          status: string
          transaction_id: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          business_unit?: string
          category: string
          counterparty?: string
          created_at?: string
          description: string
          due_date: string
          id?: string
          kind: string
          notes?: string
          paid_amount?: number | null
          paid_at?: string | null
          payment_method?: string | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          business_unit?: string
          category?: string
          counterparty?: string
          created_at?: string
          description?: string
          due_date?: string
          id?: string
          kind?: string
          notes?: string
          paid_amount?: number | null
          paid_at?: string | null
          payment_method?: string | null
          status?: string
          transaction_id?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_bills_transaction_id_fkey"
            columns: ["transaction_id"]
            isOneToOne: true
            referencedRelation: "transactions"
            referencedColumns: ["id"]
          },
        ]
      }
      fnrh_submissions: {
        Row: {
          created_at: string
          http_status: number | null
          id: string
          message: string | null
          protocol: string | null
          reservation_id: string
          status: string
          trigger: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          http_status?: number | null
          id?: string
          message?: string | null
          protocol?: string | null
          reservation_id: string
          status: string
          trigger: string
          user_id: string
        }
        Update: {
          created_at?: string
          http_status?: number | null
          id?: string
          message?: string | null
          protocol?: string | null
          reservation_id?: string
          status?: string
          trigger?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "fnrh_submissions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      guests: {
        Row: {
          address: string | null
          birth_date: string | null
          contact_name: string | null
          created_at: string
          discount_percent: number
          document: string | null
          document_type: string
          email: string | null
          employer_id: string | null
          full_name: string
          id: string
          marketing_opt_in: boolean
          nationality: string
          notes: string | null
          partner_status: string
          person_type: string
          phone: string | null
          rg: string | null
          rg_issuer: string | null
          signup_token: string
          state_registration: string | null
          trade_name: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          address?: string | null
          birth_date?: string | null
          contact_name?: string | null
          created_at?: string
          discount_percent?: number
          document?: string | null
          document_type?: string
          email?: string | null
          employer_id?: string | null
          full_name: string
          id?: string
          marketing_opt_in?: boolean
          nationality?: string
          notes?: string | null
          partner_status?: string
          person_type?: string
          phone?: string | null
          rg?: string | null
          rg_issuer?: string | null
          signup_token?: string
          state_registration?: string | null
          trade_name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          address?: string | null
          birth_date?: string | null
          contact_name?: string | null
          created_at?: string
          discount_percent?: number
          document?: string | null
          document_type?: string
          email?: string | null
          employer_id?: string | null
          full_name?: string
          id?: string
          marketing_opt_in?: boolean
          nationality?: string
          notes?: string | null
          partner_status?: string
          person_type?: string
          phone?: string | null
          rg?: string | null
          rg_issuer?: string | null
          signup_token?: string
          state_registration?: string | null
          trade_name?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "guests_employer_id_fkey"
            columns: ["employer_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_employees: {
        Row: {
          account_id: string
          active: boolean
          address: string
          auth_user_id: string | null
          birth_date: string | null
          cpf: string
          created_at: string
          email: string
          hired_on: string
          id: string
          job_title: string
          name: string
          phone: string
          salary: number
          shift_start: string
          sunday_interval: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          active?: boolean
          address?: string
          auth_user_id?: string | null
          birth_date?: string | null
          cpf?: string
          created_at?: string
          email?: string
          hired_on: string
          id?: string
          job_title: string
          name: string
          phone?: string
          salary?: number
          shift_start?: string
          sunday_interval?: number
          updated_at?: string
        }
        Update: {
          account_id?: string
          active?: boolean
          address?: string
          auth_user_id?: string | null
          birth_date?: string | null
          cpf?: string
          created_at?: string
          email?: string
          hired_on?: string
          id?: string
          job_title?: string
          name?: string
          phone?: string
          salary?: number
          shift_start?: string
          sunday_interval?: number
          updated_at?: string
        }
        Relationships: []
      }
      hr_entries: {
        Row: {
          account_id: string
          created_at: string
          created_by: string
          employee_id: string | null
          id: string
          kind: string
          payload: NonNullable<Json>
          period: string
          status: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          created_at?: string
          created_by: string
          employee_id?: string | null
          id?: string
          kind: string
          payload?: NonNullable<Json>
          period?: string
          status?: string
          updated_at?: string
        }
        Update: {
          account_id?: string
          created_at?: string
          created_by?: string
          employee_id?: string | null
          id?: string
          kind?: string
          payload?: NonNullable<Json>
          period?: string
          status?: string
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "hr_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "hr_employees"
            referencedColumns: ["id"]
          },
        ]
      }
      hr_punches: {
        Row: {
          account_id: string
          accuracy: number
          actor_id: string
          employee_id: string
          id: string
          kind: string
          latitude: number
          longitude: number
          receipt_hash: string
          recorded_at: string
          sequence: number
        }
        ComputedFields: never
        Insert: {
          account_id: string
          accuracy: number
          actor_id: string
          employee_id: string
          id?: string
          kind: string
          latitude: number
          longitude: number
          receipt_hash?: string
          recorded_at?: string
          sequence?: never
        }
        Update: {
          account_id?: string
          accuracy?: number
          actor_id?: string
          employee_id?: string
          id?: string
          kind?: string
          latitude?: number
          longitude?: number
          receipt_hash?: string
          recorded_at?: string
          sequence?: never
        }
        Relationships: [
          {
            foreignKeyName: "hr_punches_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "hr_employees"
            referencedColumns: ["id"]
          },
        ]
      }
      ical_conflicts: {
        Row: {
          check_in: string
          check_out: string
          created_at: string
          external_uid: string
          feed_id: string
          id: string
          panel_reservation_ids: string[]
          resolution: string | null
          room_id: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          check_in: string
          check_out: string
          created_at?: string
          external_uid: string
          feed_id: string
          id?: string
          panel_reservation_ids?: string[]
          resolution?: string | null
          room_id: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          check_in?: string
          check_out?: string
          created_at?: string
          external_uid?: string
          feed_id?: string
          id?: string
          panel_reservation_ids?: string[]
          resolution?: string | null
          room_id?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ical_conflicts_feed_id_fkey"
            columns: ["feed_id"]
            isOneToOne: false
            referencedRelation: "ical_feeds"
            referencedColumns: ["id"]
          },
        ]
      }
      ical_feeds: {
        Row: {
          active: boolean
          created_at: string
          export_token: string
          id: string
          import_url: string
          last_attempted_at: string | null
          last_error: string | null
          last_synced_at: string | null
          provider: string
          room_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          export_token?: string
          id?: string
          import_url?: string
          last_attempted_at?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          provider: string
          room_id: string
          user_id: string
        }
        Update: {
          active?: boolean
          created_at?: string
          export_token?: string
          id?: string
          import_url?: string
          last_attempted_at?: string | null
          last_error?: string | null
          last_synced_at?: string | null
          provider?: string
          room_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "ical_feeds_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      ingredients: {
        Row: {
          barcode: string | null
          business_unit: string
          created_at: string
          id: string
          internal_code: string | null
          min_stock: number
          name: string
          stock_quantity: number
          supplier: string | null
          unit: string
          unit_cost: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          barcode?: string | null
          business_unit?: string
          created_at?: string
          id?: string
          internal_code?: string | null
          min_stock?: number
          name: string
          stock_quantity?: number
          supplier?: string | null
          unit?: string
          unit_cost?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          barcode?: string | null
          business_unit?: string
          created_at?: string
          id?: string
          internal_code?: string | null
          min_stock?: number
          name?: string
          stock_quantity?: number
          supplier?: string | null
          unit?: string
          unit_cost?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      message_templates: {
        Row: {
          created_at: string
          id: string
          message: string
          title: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          message: string
          title: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          message?: string
          title?: string
          user_id?: string
        }
        Relationships: []
      }
      order_items: {
        Row: {
          created_at: string
          id: string
          notes: string | null
          order_id: string
          product_id: string | null
          product_name: string
          quantity: number
          total: number | null
          unit_price: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          notes?: string | null
          order_id: string
          product_id?: string | null
          product_name: string
          quantity?: number
          total?: never
          unit_price: number
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          notes?: string | null
          order_id?: string
          product_id?: string | null
          product_name?: string
          quantity?: number
          total?: never
          unit_price?: number
          user_id?: string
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
            foreignKeyName: "order_items_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      orders: {
        Row: {
          amount_received: number | null
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          cash_register_id: string | null
          change_amount: number
          change_log: NonNullable<Json>
          closed_at: string | null
          created_at: string
          customer_document: string | null
          customer_name: string | null
          discount: number
          guest_token: string
          id: string
          kitchen_status: string | null
          number: number
          opened_at: string
          order_notes: string | null
          origin: string
          payment_method: string | null
          requested_room_id: string | null
          reservation_id: string | null
          status: string
          subtotal: number
          surcharge: number
          table_label: string | null
          total: number
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount_received?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cash_register_id?: string | null
          change_amount?: number
          change_log?: NonNullable<Json>
          closed_at?: string | null
          created_at?: string
          customer_document?: string | null
          customer_name?: string | null
          discount?: number
          guest_token?: string
          id?: string
          kitchen_status?: string | null
          number?: number
          opened_at?: string
          order_notes?: string | null
          origin?: string
          payment_method?: string | null
          requested_room_id?: string | null
          reservation_id?: string | null
          status?: string
          subtotal?: number
          surcharge?: number
          table_label?: string | null
          total?: number
          updated_at?: string
          user_id: string
        }
        Update: {
          amount_received?: number | null
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          cash_register_id?: string | null
          change_amount?: number
          change_log?: NonNullable<Json>
          closed_at?: string | null
          created_at?: string
          customer_document?: string | null
          customer_name?: string | null
          discount?: number
          guest_token?: string
          id?: string
          kitchen_status?: string | null
          number?: number
          opened_at?: string
          order_notes?: string | null
          origin?: string
          payment_method?: string | null
          requested_room_id?: string | null
          reservation_id?: string | null
          status?: string
          subtotal?: number
          surcharge?: number
          table_label?: string | null
          total?: number
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "orders_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_register_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_registers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_requested_room_id_fkey"
            columns: ["requested_room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "orders_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      product_categories: {
        Row: {
          created_at: string
          id: string
          name: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          id?: string
          name: string
          user_id: string
        }
        Update: {
          created_at?: string
          id?: string
          name?: string
          user_id?: string
        }
        Relationships: []
      }
      product_ingredients: {
        Row: {
          id: string
          ingredient_id: string
          product_id: string
          quantity: number
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          ingredient_id: string
          product_id: string
          quantity: number
          user_id: string
        }
        Update: {
          id?: string
          ingredient_id?: string
          product_id?: string
          quantity?: number
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "product_ingredients_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ingredients_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "low_stock_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "product_ingredients_product_id_fkey"
            columns: ["product_id"]
            isOneToOne: false
            referencedRelation: "products"
            referencedColumns: ["id"]
          },
        ]
      }
      products: {
        Row: {
          active: boolean
          barcode: string | null
          category: string
          cost: number
          created_at: string
          description: string | null
          id: string
          internal_code: string | null
          name: string
          on_menu: boolean
          price: number
          stock_ingredient_id: string | null
          unit: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          barcode?: string | null
          category?: string
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          internal_code?: string | null
          name: string
          on_menu?: boolean
          price?: number
          stock_ingredient_id?: string | null
          unit?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          active?: boolean
          barcode?: string | null
          category?: string
          cost?: number
          created_at?: string
          description?: string | null
          id?: string
          internal_code?: string | null
          name?: string
          on_menu?: boolean
          price?: number
          stock_ingredient_id?: string | null
          unit?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "products_stock_ingredient_id_fkey"
            columns: ["stock_ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "products_stock_ingredient_id_fkey"
            columns: ["stock_ingredient_id"]
            isOneToOne: false
            referencedRelation: "low_stock_alerts"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          device_label: string | null
          endpoint: string
          id: string
          p256dh: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          auth: string
          created_at?: string
          device_label?: string | null
          endpoint: string
          id?: string
          p256dh: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          device_label?: string | null
          endpoint?: string
          id?: string
          p256dh?: string
          user_id?: string
        }
        Relationships: []
      }
      reservation_guests: {
        Row: {
          created_at: string
          fnrh_snapshot: Json | null
          guest_id: string
          id: string
          is_primary: boolean
          reservation_id: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          created_at?: string
          fnrh_snapshot?: Json | null
          guest_id: string
          id?: string
          is_primary?: boolean
          reservation_id: string
          user_id: string
        }
        Update: {
          created_at?: string
          fnrh_snapshot?: Json | null
          guest_id?: string
          id?: string
          is_primary?: boolean
          reservation_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservation_guests_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservation_guests_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      reservations: {
        Row: {
          block_reason: string | null
          breakfast: boolean
          check_in: string
          check_out: string
          company_id: string | null
          created_at: string
          external_uid: string | null
          fnrh_error: string | null
          fnrh_protocol: string | null
          fnrh_sent_at: string | null
          fnrh_status: string
          guest_document: string | null
          guest_email: string | null
          guest_id: string | null
          guest_name: string
          guest_phone: string | null
          guests_count: number
          ical_dismissed_at: string | null
          id: string
          import_feed_id: string | null
          merged_into: string | null
          notes: string | null
          origin_kind: string | null
          ota_locator: string | null
          paid_amount: number
          payment_method: string | null
          payment_proof_path: string | null
          precheckin_completed_at: string | null
          precheckin_token: string | null
          resolution_history: NonNullable<Json>
          room_id: string
          source: string | null
          status: string
          total_amount: number
          travel_purpose: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          block_reason?: string | null
          breakfast?: boolean
          check_in: string
          check_out: string
          company_id?: string | null
          created_at?: string
          external_uid?: string | null
          fnrh_error?: string | null
          fnrh_protocol?: string | null
          fnrh_sent_at?: string | null
          fnrh_status?: string
          guest_document?: string | null
          guest_email?: string | null
          guest_id?: string | null
          guest_name: string
          guest_phone?: string | null
          guests_count?: number
          ical_dismissed_at?: string | null
          id?: string
          import_feed_id?: string | null
          merged_into?: string | null
          notes?: string | null
          origin_kind?: string | null
          ota_locator?: string | null
          paid_amount?: number
          payment_method?: string | null
          payment_proof_path?: string | null
          precheckin_completed_at?: string | null
          precheckin_token?: string | null
          resolution_history?: NonNullable<Json>
          room_id: string
          source?: string | null
          status?: string
          total_amount?: number
          travel_purpose?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          block_reason?: string | null
          breakfast?: boolean
          check_in?: string
          check_out?: string
          company_id?: string | null
          created_at?: string
          external_uid?: string | null
          fnrh_error?: string | null
          fnrh_protocol?: string | null
          fnrh_sent_at?: string | null
          fnrh_status?: string
          guest_document?: string | null
          guest_email?: string | null
          guest_id?: string | null
          guest_name?: string
          guest_phone?: string | null
          guests_count?: number
          ical_dismissed_at?: string | null
          id?: string
          import_feed_id?: string | null
          merged_into?: string | null
          notes?: string | null
          origin_kind?: string | null
          ota_locator?: string | null
          paid_amount?: number
          payment_method?: string | null
          payment_proof_path?: string | null
          precheckin_completed_at?: string | null
          precheckin_token?: string | null
          resolution_history?: NonNullable<Json>
          room_id?: string
          source?: string | null
          status?: string
          total_amount?: number
          travel_purpose?: string | null
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "reservations_company_id_fkey"
            columns: ["company_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_import_feed_id_fkey"
            columns: ["import_feed_id"]
            isOneToOne: false
            referencedRelation: "ical_feeds"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_merged_into_fkey"
            columns: ["merged_into"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "reservations_room_id_fkey"
            columns: ["room_id"]
            isOneToOne: false
            referencedRelation: "rooms"
            referencedColumns: ["id"]
          },
        ]
      }
      rooms: {
        Row: {
          amenities: string[]
          bed_configuration: NonNullable<Json>
          capacity: number
          created_at: string
          daily_rate: number
          ical_url: string
          id: string
          name: string
          notes: string | null
          photo_paths: string[]
          public_description: string
          room_position: string
          room_type: string
          status: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amenities?: string[]
          bed_configuration?: NonNullable<Json>
          capacity?: number
          created_at?: string
          daily_rate?: number
          ical_url?: string
          id?: string
          name: string
          notes?: string | null
          photo_paths?: string[]
          public_description?: string
          room_position?: string
          room_type?: string
          status?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amenities?: string[]
          bed_configuration?: NonNullable<Json>
          capacity?: number
          created_at?: string
          daily_rate?: number
          ical_url?: string
          id?: string
          name?: string
          notes?: string | null
          photo_paths?: string[]
          public_description?: string
          room_position?: string
          room_type?: string
          status?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      site_reviews: {
        Row: {
          autor: string
          created_at: string
          data: string
          fonte: string
          id: string
          nota: number
          ordem: number
          texto: string
          user_id: string
          visivel: boolean
        }
        ComputedFields: never
        Insert: {
          autor: string
          created_at?: string
          data: string
          fonte?: string
          id?: string
          nota: number
          ordem?: number
          texto: string
          user_id: string
          visivel?: boolean
        }
        Update: {
          autor?: string
          created_at?: string
          data?: string
          fonte?: string
          id?: string
          nota?: number
          ordem?: number
          texto?: string
          user_id?: string
          visivel?: boolean
        }
        Relationships: []
      }
      site_settings: {
        Row: {
          settings: NonNullable<Json>
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          settings?: NonNullable<Json>
          updated_at?: string
          user_id: string
        }
        Update: {
          settings?: NonNullable<Json>
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      stock_movements: {
        Row: {
          actor_id: string | null
          balance_after: number | null
          balance_before: number | null
          created_at: string
          id: string
          ingredient_id: string
          invoice: string | null
          movement_reason: string | null
          movement_type: string
          notes: string | null
          order_id: string | null
          quantity: number
          reason: string | null
          supplier: string | null
          total_cost: number | null
          unit_cost: number | null
          user_id: string
        }
        ComputedFields: never
        Insert: {
          actor_id?: string | null
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          id?: string
          ingredient_id: string
          invoice?: string | null
          movement_reason?: string | null
          movement_type: string
          notes?: string | null
          order_id?: string | null
          quantity: number
          reason?: string | null
          supplier?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          user_id: string
        }
        Update: {
          actor_id?: string | null
          balance_after?: number | null
          balance_before?: number | null
          created_at?: string
          id?: string
          ingredient_id?: string
          invoice?: string | null
          movement_reason?: string | null
          movement_type?: string
          notes?: string | null
          order_id?: string | null
          quantity?: number
          reason?: string | null
          supplier?: string | null
          total_cost?: number | null
          unit_cost?: number | null
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "stock_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "ingredients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_ingredient_id_fkey"
            columns: ["ingredient_id"]
            isOneToOne: false
            referencedRelation: "low_stock_alerts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "stock_movements_order_fk"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
        ]
      }
      tarifas_config: {
        Row: {
          base_rate_with_breakfast: number
          base_rate_without_breakfast: number
          breakfast_default: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          base_rate_with_breakfast: number
          base_rate_without_breakfast: number
          breakfast_default?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          base_rate_with_breakfast?: number
          base_rate_without_breakfast?: number
          breakfast_default?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      transactions: {
        Row: {
          amount: number
          business_unit: string
          cash_register_id: string | null
          category: string
          created_at: string
          description: string
          due_date: string
          id: string
          order_id: string | null
          payment_method: string | null
          reservation_id: string | null
          status: string
          type: string
          updated_at: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          business_unit?: string
          cash_register_id?: string | null
          category: string
          created_at?: string
          description: string
          due_date: string
          id?: string
          order_id?: string | null
          payment_method?: string | null
          reservation_id?: string | null
          status?: string
          type: string
          updated_at?: string
          user_id: string
        }
        Update: {
          amount?: number
          business_unit?: string
          cash_register_id?: string | null
          category?: string
          created_at?: string
          description?: string
          due_date?: string
          id?: string
          order_id?: string | null
          payment_method?: string | null
          reservation_id?: string | null
          status?: string
          type?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "transactions_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_register_summary"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_cash_register_id_fkey"
            columns: ["cash_register_id"]
            isOneToOne: false
            referencedRelation: "cash_registers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_order_id_fkey"
            columns: ["order_id"]
            isOneToOne: false
            referencedRelation: "orders"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "transactions_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          account_id: string
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          account_id: string
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          account_id?: string
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      whatsapp_outbox: {
        Row: {
          channel: string
          created_at: string
          guest_id: string | null
          id: string
          message: string
          moment: string
          phone: string
          reservation_id: string
          sent_at: string | null
          status: string
          template_key: string
          user_id: string
        }
        ComputedFields: never
        Insert: {
          channel?: string
          created_at?: string
          guest_id?: string | null
          id?: string
          message: string
          moment: string
          phone: string
          reservation_id: string
          sent_at?: string | null
          status?: string
          template_key: string
          user_id: string
        }
        Update: {
          channel?: string
          created_at?: string
          guest_id?: string | null
          id?: string
          message?: string
          moment?: string
          phone?: string
          reservation_id?: string
          sent_at?: string | null
          status?: string
          template_key?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_outbox_guest_id_fkey"
            columns: ["guest_id"]
            isOneToOne: false
            referencedRelation: "guests"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_outbox_reservation_id_fkey"
            columns: ["reservation_id"]
            isOneToOne: false
            referencedRelation: "reservations"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Views: {
      cash_register_summary: {
        Row: {
          closed_at: string | null
          closing_amount: number | null
          entradas: number | null
          id: string | null
          opened_at: string | null
          opening_amount: number | null
          saidas: number | null
          saldo_esperado: number | null
          status: string | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
      low_stock_alerts: {
        Row: {
          id: string | null
          min_stock: number | null
          name: string | null
          shortage: number | null
          stock_quantity: number | null
          unit: string | null
          user_id: string | null
        }
        ComputedFields: never
        Insert: {
          id?: string | null
          min_stock?: number | null
          name?: string | null
          shortage?: never
          stock_quantity?: number | null
          unit?: string | null
          user_id?: string | null
        }
        Update: {
          id?: string | null
          min_stock?: number | null
          name?: string | null
          shortage?: never
          stock_quantity?: number | null
          unit?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      monthly_cash_flow: {
        Row: {
          a_pagar: number | null
          a_receber: number | null
          business_unit: string | null
          despesas: number | null
          mes: string | null
          receitas: number | null
          saldo: number | null
          user_id: string | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      account_owner: { Args: Record<PropertyKey, never>; Returns: string }
      apply_external_fnrh: {
        Args: { _reservation: string; _room: string; _submission: string }
        Returns: string
      }
      apply_ical_events: {
        Args: { _events: Json; _feed: string }
        Returns: number
      }
      apply_order_cancel: {
        Args: { _by: string; _order: string; _reason: string }
        Returns: undefined
      }
      apply_order_change: {
        Args: {
          _by: string
          _items: Json
          _menu_only: boolean
          _notes: string
          _order: string
          _reason: string
        }
        Returns: Json
      }
      approve_menu_room_charge: {
        Args: { _order: string; _reservation: string }
        Returns: string
      }
      attach_menu_order_to_stay: { Args: { _order: string }; Returns: string }
      authorize_hr_pay_write: { Args: { _actor: string }; Returns: string }
      cash_method: { Args: { _method: string }; Returns: string }
      check_in_reservation: {
        Args: { _reservation: string }
        Returns: undefined
      }
      close_cash: {
        Args: { _counts: Json; _notes: string; _register: string }
        Returns: Json
      }
      confirm_reservation_payment: {
        Args: {
          _amount: number
          _kind: string
          _method: string
          _reservation: string
        }
        Returns: Json
      }
      confirm_reservation_payment_with_ota: {
        Args: {
          _amount: number
          _kind: string
          _method: string
          _reservation: string
          _total?: number
        }
        Returns: Json
      }
      correct_cash_movement: {
        Args: {
          _amount: number
          _delete: boolean
          _description: string
          _method: string
          _movement: string
          _reason: string
        }
        Returns: undefined
      }
      create_public_pre_reservation: {
        Args: {
          _email: string
          _from: string
          _guests: number
          _id: string
          _name: string
          _notes: string
          _phone: string
          _revision: string
          _room: string
          _to: string
          _total: number
        }
        Returns: string
      }
      external_fnrh_name: { Args: { _name: string }; Returns: string }
      guest_cancel_order: { Args: { _token: string }; Returns: undefined }
      guest_change_order: {
        Args: { _items: Json; _notes: string; _token: string }
        Returns: Json
      }
      guest_order_guard: { Args: { _token: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      hr_is_admin: { Args: { _account: string }; Returns: boolean }
      hr_record_punch: {
        Args: {
          _accuracy: number
          _employee: string
          _kind: string
          _latitude: number
          _longitude: number
        }
        Returns: {
          account_id: string
          accuracy: number
          actor_id: string
          employee_id: string
          id: string
          kind: string
          latitude: number
          longitude: number
          receipt_hash: string
          recorded_at: string
          sequence: number
        }
        SetofOptions: {
          from: "*"
          to: "hr_punches"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      is_ota_payment: { Args: { _method: string }; Returns: boolean }
      link_hr_employee: {
        Args: { _actor: string; _employee: string; _user: string }
        Returns: undefined
      }
      merge_reservations: {
        Args: { _duplicate: string; _keep: string; _total?: number }
        Returns: string
      }
      mfa_satisfied: { Args: Record<PropertyKey, never>; Returns: boolean }
      move_cash: {
        Args: {
          _amount: number
          _description: string
          _register: string
          _type: string
        }
        Returns: undefined
      }
      move_reservation_room: {
        Args: { _old_room_status?: string; _reservation: string; _room: string }
        Returns: undefined
      }
      normalize_guest_document: { Args: { _doc: string }; Returns: string }
      open_cash: {
        Args: { _amount: number; _operator: string }
        Returns: string
      }
      order_lines_snapshot: { Args: { _order: string }; Returns: Json }
      public_site_snapshot: {
        Args: { _from: string; _to: string }
        Returns: Json
      }
      receive_external_fnrh: {
        Args: { _payload: Json; _receipt: string; _token: string }
        Returns: Json
      }
      record_inventory_movement: {
        Args: {
          _cost: number
          _ingredient: string
          _invoice: string
          _kind: string
          _notes: string
          _quantity: number
          _reason: string
          _supplier: string
        }
        Returns: string
      }
      record_nfse_mobile: {
        Args: {
          _key?: string
          _notes?: string
          _number?: string
          _payload: Json
          _reservation: string
          _status: string
        }
        Returns: {
          amount: number
          authorized_at: string | null
          created_at: string
          created_by: string
          id: string
          invoice_number: string | null
          issuer_snapshot: NonNullable<Json>
          last_error: string | null
          observations: string
          payload: NonNullable<Json>
          pdf_url: string | null
          protocol: string | null
          reservation_id: string
          status: string
          updated_at: string
          user_id: string
          verification_code: string | null
          xml_url: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      record_shift_receipt: {
        Args: {
          _amount: number
          _description: string
          _method: string
          _register: string
        }
        Returns: string
      }
      reopen_cash: {
        Args: { _reason: string; _register: string }
        Returns: undefined
      }
      resolve_external_fnrh: {
        Args: {
          _dismiss?: boolean
          _reservation?: string
          _room?: string
          _submission: string
        }
        Returns: string
      }
      resolve_ical_conflict: {
        Args: { _action: string; _id: string }
        Returns: Json
      }
      reverse_transaction: {
        Args: { _reason: string; _transaction: string }
        Returns: Json
      }
      save_breakfast_tariffs: { Args: { _settings: Json }; Returns: undefined }
      save_hr_employee: {
        Args: { _actor: string; _values: Json }
        Returns: string
      }
      save_hr_payroll: {
        Args: {
          _actor: string
          _employee: string
          _payload: Json
          _period: string
          _publish: boolean
        }
        Returns: undefined
      }
      save_nfse_draft: {
        Args: { _payload: Json; _request?: boolean; _reservation: string }
        Returns: {
          amount: number
          authorized_at: string | null
          created_at: string
          created_by: string
          id: string
          invoice_number: string | null
          issuer_snapshot: NonNullable<Json>
          last_error: string | null
          observations: string
          payload: NonNullable<Json>
          pdf_url: string | null
          protocol: string | null
          reservation_id: string
          status: string
          updated_at: string
          user_id: string
          verification_code: string | null
          xml_url: string | null
        }
        SetofOptions: {
          from: "*"
          to: "fiscal_documents"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      save_product_category: {
        Args: { _id?: string; _name?: string }
        Returns: string
      }
      save_stock_product: {
        Args: { _id?: string; _values?: Json }
        Returns: string
      }
      seed_convenience_categories: {
        Args: { _account: string }
        Returns: undefined
      }
      set_member_role: {
        Args: {
          _member: string
          _role: Database["public"]["Enums"]["app_role"]
        }
        Returns: undefined
      }
      settle_checkout: {
        Args: { _method: string; _reservation: string }
        Returns: undefined
      }
      settle_checkout_with_ota: {
        Args: {
          _consumption_method?: string
          _method: string
          _reservation: string
          _total?: number
        }
        Returns: undefined
      }
      settle_order: {
        Args: { _method: string; _order: string }
        Returns: undefined
      }
      settle_pdv_sale: {
        Args: {
          _discount?: number
          _document?: string
          _method: string
          _order: string
          _received?: number
          _surcharge?: number
        }
        Returns: Json
      }
      staff_cancel_order: {
        Args: { _order: string; _reason?: string }
        Returns: undefined
      }
      staff_change_order: {
        Args: { _items: Json; _notes: string; _order: string; _reason?: string }
        Returns: Json
      }
      staff_order_guard: { Args: { _order: string }; Returns: undefined }
      sync_ical_feed: { Args: { _events: Json; _feed: string }; Returns: Json }
      valid_stay_payment: { Args: { _method: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "recepcao"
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
      app_role: ["admin", "recepcao"],
    },
  },
} as const

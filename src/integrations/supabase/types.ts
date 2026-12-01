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
    PostgrestVersion: "13.0.5"
  }
  public: {
    Tables: {
      accounting_month_closes: {
        Row: {
          closed_at: string
          closed_by: string
          id: string
          month: string
          notes: string | null
          reopen_reason: string | null
          reopened_at: string | null
          reopened_by: string | null
          summary: Json
          yard_id: string
        }
        Insert: {
          closed_at?: string
          closed_by: string
          id?: string
          month: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          summary: Json
          yard_id: string
        }
        Update: {
          closed_at?: string
          closed_by?: string
          id?: string
          month?: string
          notes?: string | null
          reopen_reason?: string | null
          reopened_at?: string | null
          reopened_by?: string | null
          summary?: Json
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "accounting_month_closes_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_counts: {
        Row: {
          counted_by: string
          counted_cash: number
          created_at: string
          difference: number | null
          expected_cash: number
          id: string
          notes: string | null
          original_counted_cash: number | null
          payment_count: number
          recount_reason: string | null
          recounted_at: string | null
          recounted_by: string | null
          shift: Database["public"]["Enums"]["work_shift"]
          shift_date: string
          yard_id: string
        }
        Insert: {
          counted_by: string
          counted_cash: number
          created_at?: string
          difference?: number | null
          expected_cash: number
          id?: string
          notes?: string | null
          original_counted_cash?: number | null
          payment_count: number
          recount_reason?: string | null
          recounted_at?: string | null
          recounted_by?: string | null
          shift: Database["public"]["Enums"]["work_shift"]
          shift_date: string
          yard_id: string
        }
        Update: {
          counted_by?: string
          counted_cash?: number
          created_at?: string
          difference?: number | null
          expected_cash?: number
          id?: string
          notes?: string | null
          original_counted_cash?: number | null
          payment_count?: number
          recount_reason?: string | null
          recounted_at?: string | null
          recounted_by?: string | null
          shift?: Database["public"]["Enums"]["work_shift"]
          shift_date?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "cash_counts_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      activity_log: {
        Row: {
          action: Database["public"]["Enums"]["activity_action"]
          container_id: string | null
          container_number: string | null
          created_at: string
          id: string
          metadata: Json
          occurred_at: string
          shift: Database["public"]["Enums"]["work_shift"]
          user_id: string
          yard_id: string
        }
        Insert: {
          action: Database["public"]["Enums"]["activity_action"]
          container_id?: string | null
          container_number?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          occurred_at?: string
          shift: Database["public"]["Enums"]["work_shift"]
          user_id: string
          yard_id: string
        }
        Update: {
          action?: Database["public"]["Enums"]["activity_action"]
          container_id?: string | null
          container_number?: string | null
          created_at?: string
          id?: string
          metadata?: Json
          occurred_at?: string
          shift?: Database["public"]["Enums"]["work_shift"]
          user_id?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "activity_log_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      bookings: {
        Row: {
          booking_number: string
          created_at: string
          created_by: string
          customer_name: string
          gated_out_containers: number
          id: string
          shipping_line: string | null
          status: string
          total_containers: number
          updated_at: string
          yard_id: string
        }
        Insert: {
          booking_number: string
          created_at?: string
          created_by: string
          customer_name: string
          gated_out_containers?: number
          id?: string
          shipping_line?: string | null
          status?: string
          total_containers: number
          updated_at?: string
          yard_id: string
        }
        Update: {
          booking_number?: string
          created_at?: string
          created_by?: string
          customer_name?: string
          gated_out_containers?: number
          id?: string
          shipping_line?: string | null
          status?: string
          total_containers?: number
          updated_at?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "bookings_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      container_port_data: {
        Row: {
          container_number: string
          container_type: string | null
          created_at: string
          daily_demurrage: number
          free_days: number
          id: string
          last_source: string
          port_arrival_date: string
          shipping_line: string
          updated_at: string
          yard_id: string
        }
        Insert: {
          container_number: string
          container_type?: string | null
          created_at?: string
          daily_demurrage: number
          free_days: number
          id?: string
          last_source?: string
          port_arrival_date: string
          shipping_line: string
          updated_at?: string
          yard_id: string
        }
        Update: {
          container_number?: string
          container_type?: string | null
          created_at?: string
          daily_demurrage?: number
          free_days?: number
          id?: string
          last_source?: string
          port_arrival_date?: string
          shipping_line?: string
          updated_at?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "container_port_data_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      container_visits: {
        Row: {
          booking_id: string | null
          booking_number: string | null
          container_id: string
          created_at: string
          created_by: string
          daily_demurrage: number | null
          driver_name: string | null
          fees: number | null
          free_days: number
          gate_in_time: string
          gate_out_driver_name: string | null
          gate_out_time: string | null
          gate_out_truck_number: string | null
          gated_out_by: string | null
          id: string
          port_arrival_date: string | null
          seal_number: string | null
          status: string
          ticket_number: number
          truck_number: string | null
          updated_at: string
          yard_block: string | null
          yard_id: string
          yard_row: string | null
        }
        Insert: {
          booking_id?: string | null
          booking_number?: string | null
          container_id: string
          created_at?: string
          created_by: string
          daily_demurrage?: number | null
          driver_name?: string | null
          fees?: number | null
          free_days?: number
          gate_in_time?: string
          gate_out_driver_name?: string | null
          gate_out_time?: string | null
          gate_out_truck_number?: string | null
          gated_out_by?: string | null
          id?: string
          port_arrival_date?: string | null
          seal_number?: string | null
          status?: string
          ticket_number?: number
          truck_number?: string | null
          updated_at?: string
          yard_block?: string | null
          yard_id: string
          yard_row?: string | null
        }
        Update: {
          booking_id?: string | null
          booking_number?: string | null
          container_id?: string
          created_at?: string
          created_by?: string
          daily_demurrage?: number | null
          driver_name?: string | null
          fees?: number | null
          free_days?: number
          gate_in_time?: string
          gate_out_driver_name?: string | null
          gate_out_time?: string | null
          gate_out_truck_number?: string | null
          gated_out_by?: string | null
          id?: string
          port_arrival_date?: string | null
          seal_number?: string | null
          status?: string
          ticket_number?: number
          truck_number?: string | null
          updated_at?: string
          yard_block?: string | null
          yard_id?: string
          yard_row?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "container_visits_booking_id_fkey"
            columns: ["booking_id"]
            isOneToOne: false
            referencedRelation: "bookings"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "container_visits_container_id_fkey"
            columns: ["container_id"]
            isOneToOne: false
            referencedRelation: "containers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "container_visits_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      containers: {
        Row: {
          container_number: string
          container_type: string
          created_at: string
          id: string
          shipping_line: string
          updated_at: string
        }
        Insert: {
          container_number: string
          container_type: string
          created_at?: string
          id?: string
          shipping_line: string
          updated_at?: string
        }
        Update: {
          container_number?: string
          container_type?: string
          created_at?: string
          id?: string
          shipping_line?: string
          updated_at?: string
        }
        Relationships: []
      }
      demurrage_payments: {
        Row: {
          chargeable_days: number
          collected_by: string
          container_number: string
          created_at: string
          demurrage_amount: number
          handling_fee: number
          id: string
          payment_method: string
          service_fee: number
          shipping_line: string
          shipping_line_share: number
          total_collected: number
          transfer_id: string | null
          transferred: boolean
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          yard_id: string
          yard_share: number
        }
        Insert: {
          chargeable_days: number
          collected_by: string
          container_number: string
          created_at?: string
          demurrage_amount: number
          handling_fee?: number
          id?: string
          payment_method?: string
          service_fee?: number
          shipping_line: string
          shipping_line_share?: number
          total_collected: number
          transfer_id?: string | null
          transferred?: boolean
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          yard_id: string
          yard_share?: number
        }
        Update: {
          chargeable_days?: number
          collected_by?: string
          container_number?: string
          created_at?: string
          demurrage_amount?: number
          handling_fee?: number
          id?: string
          payment_method?: string
          service_fee?: number
          shipping_line?: string
          shipping_line_share?: number
          total_collected?: number
          transfer_id?: string | null
          transferred?: boolean
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          yard_id?: string
          yard_share?: number
        }
        Relationships: [
          {
            foreignKeyName: "demurrage_payments_transfer_id_fkey"
            columns: ["transfer_id"]
            isOneToOne: false
            referencedRelation: "shipping_line_transfers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "demurrage_payments_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      edi_transmissions: {
        Row: {
          ack_received_at: string | null
          carrier: string
          container_number: string
          created_at: string | null
          edi_content: string | null
          error_message: string | null
          filename: string | null
          id: string
          sent_at: string | null
          status: string | null
          transaction_type: string
          yard_id: string
        }
        Insert: {
          ack_received_at?: string | null
          carrier: string
          container_number: string
          created_at?: string | null
          edi_content?: string | null
          error_message?: string | null
          filename?: string | null
          id?: string
          sent_at?: string | null
          status?: string | null
          transaction_type: string
          yard_id: string
        }
        Update: {
          ack_received_at?: string | null
          carrier?: string
          container_number?: string
          created_at?: string | null
          edi_content?: string | null
          error_message?: string | null
          filename?: string | null
          id?: string
          sent_at?: string | null
          status?: string | null
          transaction_type?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "edi_transmissions_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      inspector_checks: {
        Row: {
          cancel_reason: string | null
          cancelled_at: string | null
          cancelled_by: string | null
          container_number: string
          container_type: string | null
          created_at: string
          grade: string
          id: string
          inspector_id: string
          notes: string | null
          photo_urls: Json | null
          status: string
          updated_at: string
          yard_id: string
        }
        Insert: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          container_number: string
          container_type?: string | null
          created_at?: string
          grade: string
          id?: string
          inspector_id: string
          notes?: string | null
          photo_urls?: Json | null
          status?: string
          updated_at?: string
          yard_id: string
        }
        Update: {
          cancel_reason?: string | null
          cancelled_at?: string | null
          cancelled_by?: string | null
          container_number?: string
          container_type?: string | null
          created_at?: string
          grade?: string
          id?: string
          inspector_id?: string
          notes?: string | null
          photo_urls?: Json | null
          status?: string
          updated_at?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "inspector_checks_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      lot_locations: {
        Row: {
          active: boolean
          capacity: number
          code: string
          created_at: string
          created_by: string | null
          id: string
          kind: string
          match_key: string
          row_label: string | null
          slot: string | null
          yard_id: string
          zone: string
        }
        Insert: {
          active?: boolean
          capacity?: number
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          match_key?: string
          row_label?: string | null
          slot?: string | null
          yard_id: string
          zone: string
        }
        Update: {
          active?: boolean
          capacity?: number
          code?: string
          created_at?: string
          created_by?: string | null
          id?: string
          kind?: string
          match_key?: string
          row_label?: string | null
          slot?: string | null
          yard_id?: string
          zone?: string
        }
        Relationships: [
          {
            foreignKeyName: "lot_locations_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      manufacturers: {
        Row: {
          active: boolean
          code: string
          contact_email: string | null
          created_at: string
          default_daily_rate: number | null
          default_free_days: number
          id: string
          name: string
          yard_id: string
        }
        Insert: {
          active?: boolean
          code: string
          contact_email?: string | null
          created_at?: string
          default_daily_rate?: number | null
          default_free_days?: number
          id?: string
          name: string
          yard_id: string
        }
        Update: {
          active?: boolean
          code?: string
          contact_email?: string | null
          created_at?: string
          default_daily_rate?: number | null
          default_free_days?: number
          id?: string
          name?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "manufacturers_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          created_at: string
          full_name: string | null
          id: string
          manufacturer_id: string | null
          role: Database["public"]["Enums"]["app_role"]
          shipping_line: string | null
          updated_at: string
          user_id: string
          username: string | null
          yard_id: string | null
        }
        Insert: {
          created_at?: string
          full_name?: string | null
          id?: string
          manufacturer_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          shipping_line?: string | null
          updated_at?: string
          user_id: string
          username?: string | null
          yard_id?: string | null
        }
        Update: {
          created_at?: string
          full_name?: string | null
          id?: string
          manufacturer_id?: string | null
          role?: Database["public"]["Enums"]["app_role"]
          shipping_line?: string | null
          updated_at?: string
          user_id?: string
          username?: string | null
          yard_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "profiles_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      shipping_line_transfers: {
        Row: {
          amount_transferred: number
          created_at: string
          id: string
          notes: string | null
          payment_count: number | null
          receipt_url: string | null
          reference: string | null
          shipping_line: string
          transferred_at: string
          transferred_by: string
          void_reason: string | null
          voided_at: string | null
          voided_by: string | null
          yard_id: string
        }
        Insert: {
          amount_transferred: number
          created_at?: string
          id?: string
          notes?: string | null
          payment_count?: number | null
          receipt_url?: string | null
          reference?: string | null
          shipping_line: string
          transferred_at?: string
          transferred_by: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          yard_id: string
        }
        Update: {
          amount_transferred?: number
          created_at?: string
          id?: string
          notes?: string | null
          payment_count?: number | null
          receipt_url?: string | null
          reference?: string | null
          shipping_line?: string
          transferred_at?: string
          transferred_by?: string
          void_reason?: string | null
          voided_at?: string | null
          voided_by?: string | null
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "shipping_line_transfers_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      shipping_lines: {
        Row: {
          active: boolean
          code: string
          contact_email: string | null
          created_at: string
          default_daily_demurrage: number | null
          default_free_days: number
          id: string
          name: string
        }
        Insert: {
          active?: boolean
          code: string
          contact_email?: string | null
          created_at?: string
          default_daily_demurrage?: number | null
          default_free_days?: number
          id?: string
          name: string
        }
        Update: {
          active?: boolean
          code?: string
          contact_email?: string | null
          created_at?: string
          default_daily_demurrage?: number | null
          default_free_days?: number
          id?: string
          name?: string
        }
        Relationships: []
      }
      user_permissions: {
        Row: {
          granted_at: string
          permission: string
          user_id: string
        }
        Insert: {
          granted_at?: string
          permission: string
          user_id: string
        }
        Update: {
          granted_at?: string
          permission?: string
          user_id?: string
        }
        Relationships: []
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Insert: {
          id?: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
      vehicles: {
        Row: {
          color: string | null
          created_at: string
          id: string
          manufacturer_id: string
          model: string | null
          model_year: number | null
          updated_at: string
          vin: string
          yard_id: string
        }
        Insert: {
          color?: string | null
          created_at?: string
          id?: string
          manufacturer_id: string
          model?: string | null
          model_year?: number | null
          updated_at?: string
          vin: string
          yard_id: string
        }
        Update: {
          color?: string | null
          created_at?: string
          id?: string
          manufacturer_id?: string
          model?: string | null
          model_year?: number | null
          updated_at?: string
          vin?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicles_manufacturer_id_yard_id_fkey"
            columns: ["manufacturer_id", "yard_id"]
            isOneToOne: false
            referencedRelation: "manufacturers"
            referencedColumns: ["id", "yard_id"]
          },
          {
            foreignKeyName: "vehicles_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_inspections: {
        Row: {
          closed_at: string | null
          created_at: string
          fuel_level: string | null
          id: string
          inspector_id: string
          keys_present: boolean | null
          manufacturer_id: string
          notes: string | null
          odometer: number | null
          phase: string
          status: string
          vehicle_id: string
          visit_id: string
          yard_id: string
        }
        Insert: {
          closed_at?: string | null
          created_at?: string
          fuel_level?: string | null
          id?: string
          inspector_id?: string
          keys_present?: boolean | null
          manufacturer_id?: string
          notes?: string | null
          odometer?: number | null
          phase: string
          status?: string
          vehicle_id?: string
          visit_id: string
          yard_id?: string
        }
        Update: {
          closed_at?: string | null
          created_at?: string
          fuel_level?: string | null
          id?: string
          inspector_id?: string
          keys_present?: boolean | null
          manufacturer_id?: string
          notes?: string | null
          odometer?: number | null
          phase?: string
          status?: string
          vehicle_id?: string
          visit_id?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_inspections_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "vehicle_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_inspection_photos: {
        Row: {
          angle: string
          created_at: string
          file_sha256: string | null
          id: string
          inspection_id: string
          manufacturer_id: string
          note: string | null
          phase: string
          storage_path: string
          taken_by: string
          vehicle_id: string
          yard_id: string
        }
        Insert: {
          angle: string
          created_at?: string
          file_sha256?: string | null
          id?: string
          inspection_id: string
          manufacturer_id?: string
          note?: string | null
          phase?: string
          storage_path: string
          taken_by?: string
          vehicle_id?: string
          yard_id?: string
        }
        Update: {
          angle?: string
          created_at?: string
          file_sha256?: string | null
          id?: string
          inspection_id?: string
          manufacturer_id?: string
          note?: string | null
          phase?: string
          storage_path?: string
          taken_by?: string
          vehicle_id?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_inspection_photos_inspection_id_fkey"
            columns: ["inspection_id"]
            isOneToOne: false
            referencedRelation: "vehicle_inspections"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_events: {
        Row: {
          action: string
          actor: string | null
          actor_name: string | null
          at: string
          changes: Json
          device: string | null
          id: number
          manufacturer_id: string
          reason: string | null
          vehicle_id: string
          via: string | null
          visit_id: string | null
          yard_id: string
        }
        Insert: {
          action: string
          actor?: string | null
          actor_name?: string | null
          at?: string
          changes?: Json
          device?: string | null
          id?: never
          manufacturer_id: string
          reason?: string | null
          vehicle_id: string
          via?: string | null
          visit_id?: string | null
          yard_id: string
        }
        Update: {
          action?: string
          actor?: string | null
          actor_name?: string | null
          at?: string
          changes?: Json
          device?: string | null
          id?: never
          manufacturer_id?: string
          reason?: string | null
          vehicle_id?: string
          via?: string | null
          visit_id?: string | null
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_events_visit_id_fkey"
            columns: ["visit_id"]
            isOneToOne: false
            referencedRelation: "vehicle_visits"
            referencedColumns: ["id"]
          },
        ]
      }
      vehicle_visits: {
        Row: {
          created_at: string
          created_by: string
          daily_rate: number | null
          driver_name: string | null
          fees: number | null
          free_days: number
          gate_in_time: string
          gate_out_driver_name: string | null
          gate_out_time: string | null
          gate_out_truck_number: string | null
          gated_out_by: string | null
          held_at: string | null
          held_by: string | null
          hold_reason: string | null
          id: string
          is_running: boolean | null
          key_count: number | null
          location_id: string | null
          lot_slot: string | null
          lot_zone: string | null
          manufacturer_id: string
          odometer_in: number | null
          odometer_out: number | null
          status: string
          ticket_number: number
          truck_number: string | null
          updated_at: string
          vehicle_id: string
          yard_id: string
        }
        Insert: {
          created_at?: string
          created_by?: string
          daily_rate?: number | null
          driver_name?: string | null
          fees?: number | null
          free_days?: number
          gate_in_time?: string
          gate_out_driver_name?: string | null
          gate_out_time?: string | null
          gate_out_truck_number?: string | null
          gated_out_by?: string | null
          held_at?: string | null
          held_by?: string | null
          hold_reason?: string | null
          id?: string
          is_running?: boolean | null
          key_count?: number | null
          location_id?: string | null
          lot_slot?: string | null
          lot_zone?: string | null
          manufacturer_id?: string
          odometer_in?: number | null
          odometer_out?: number | null
          status?: string
          ticket_number?: number
          truck_number?: string | null
          updated_at?: string
          vehicle_id: string
          yard_id?: string
        }
        Update: {
          created_at?: string
          created_by?: string
          daily_rate?: number | null
          driver_name?: string | null
          fees?: number | null
          free_days?: number
          gate_in_time?: string
          gate_out_driver_name?: string | null
          gate_out_time?: string | null
          gate_out_truck_number?: string | null
          gated_out_by?: string | null
          held_at?: string | null
          held_by?: string | null
          hold_reason?: string | null
          id?: string
          is_running?: boolean | null
          key_count?: number | null
          location_id?: string | null
          lot_slot?: string | null
          lot_zone?: string | null
          manufacturer_id?: string
          odometer_in?: number | null
          odometer_out?: number | null
          status?: string
          ticket_number?: number
          truck_number?: string | null
          updated_at?: string
          vehicle_id?: string
          yard_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "vehicle_visits_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "lot_locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_visits_manufacturer_id_fkey"
            columns: ["manufacturer_id"]
            isOneToOne: false
            referencedRelation: "manufacturers"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_visits_vehicle_id_fkey"
            columns: ["vehicle_id"]
            isOneToOne: false
            referencedRelation: "vehicles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "vehicle_visits_yard_id_fkey"
            columns: ["yard_id"]
            isOneToOne: false
            referencedRelation: "yards"
            referencedColumns: ["id"]
          },
        ]
      }
      yards: {
        Row: {
          code: string
          created_at: string
          created_by: string
          id: string
          kind: string
          name: string
          updated_at: string
        }
        Insert: {
          code: string
          created_at?: string
          created_by: string
          id?: string
          kind?: string
          name: string
          updated_at?: string
        }
        Update: {
          code?: string
          created_at?: string
          created_by?: string
          id?: string
          kind?: string
          name?: string
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      container_demurrage: {
        Row: {
          chargeable_days: number | null
          container_number: string | null
          daily_demurrage: number | null
          days_from_arrival: number | null
          demurrage_amount: number | null
          free_days: number | null
          port_arrival_date: string | null
          shipping_line: string | null
        }
        Insert: {
          chargeable_days?: never
          container_number?: string | null
          daily_demurrage?: number | null
          days_from_arrival?: never
          demurrage_amount?: never
          free_days?: number | null
          port_arrival_date?: string | null
          shipping_line?: string | null
        }
        Update: {
          chargeable_days?: never
          container_number?: string | null
          daily_demurrage?: number | null
          days_from_arrival?: never
          demurrage_amount?: never
          free_days?: number | null
          port_arrival_date?: string | null
          shipping_line?: string | null
        }
        Relationships: []
      }
    }
    Functions: {
      admin_delete_container: {
        Args: { _reason: string; _visit_id: string }
        Returns: Json
      }
      admin_edit_booking: {
        Args: { _booking_id: string; _changes: Json; _reason: string }
        Returns: Json
      }
      admin_edit_container: {
        Args: { _changes: Json; _reason: string; _visit_id: string }
        Returns: Json
      }
      cancel_inspection: {
        Args: { _check_id: string; _reason: string }
        Returns: undefined
      }
      car_lot_edit_car: {
        Args: { _reason?: string; _vehicle: Json; _visit: Json; _visit_id: string }
        Returns: undefined
      }
      car_lot_move: {
        Args: {
          _device?: string
          _location_id?: string
          _override_reason?: string
          _slot?: string
          _via?: string
          _visit_id: string
          _zone?: string
        }
        Returns: string
      }
      container_for_gate_in: {
        Args: {
          _check_only?: boolean
          _container_number: string
          _container_type: string
          _shipping_line: string
          _yard_id: string
        }
        Returns: string
      }
      get_user_role: {
        Args: { user_id: string }
        Returns: Database["public"]["Enums"]["app_role"]
      }
      increment_gated_out_containers: {
        Args: { booking_num: string }
        Returns: undefined
      }
      record_shipping_line_transfer: {
        Args: {
          _notes?: string | null
          _payment_ids: string[]
          _receipt_path: string
          _reference?: string | null
          _shipping_line: string
          _yard_id: string
        }
        Returns: Json
      }
      edit_shipping_line_transfer: {
        Args: {
          _notes: string | null
          _reason: string
          _reference: string | null
          _transfer_id: string
        }
        Returns: undefined
      }
      void_demurrage_payment: {
        Args: { _payment_id: string; _reason: string }
        Returns: undefined
      }
      void_shipping_line_transfer: {
        Args: { _reason: string; _transfer_id: string }
        Returns: Json
      }
      close_accounting_month: {
        Args: { _month: string; _notes?: string | null; _yard_id: string }
        Returns: Json
      }
      record_cash_count: {
        Args: {
          _counted: number
          _notes?: string | null
          _shift: Database["public"]["Enums"]["work_shift"]
          _shift_date: string
        }
        Returns: string
      }
      reopen_accounting_month: {
        Args: { _close_id: string; _reason: string }
        Returns: undefined
      }
      recount_cash: {
        Args: { _cash_count_id: string; _counted: number; _reason: string }
        Returns: undefined
      }
      rename_container: {
        Args: {
          _container_id: string
          _new_number: string
          _reason?: string | null
        }
        Returns: { new_number: string; old_number: string }[]
      }
    }
    Enums: {
      activity_action:
        | "gate_in"
        | "gate_out"
        | "reserve"
        | "unreserve"
        | "demurrage_collected"
        | "inspection_cancelled"
        | "container_renamed"
        | "container_edited"
        | "booking_edited"
        | "demurrage_transferred"
        | "payment_voided"
        | "transfer_voided"
        | "transfer_edited"
        | "month_closed"
        | "month_reopened"
        | "cash_counted"
        | "cash_recounted"
        | "port_data_imported"
        | "port_list_overridden"
        | "container_deleted"
      app_role:
        | "admin"
        | "user"
        | "super_admin"
        | "inspector"
        | "line_rep"
        | "manufacturer_rep"
        | "read_only_admin"
      container_status: "in-yard" | "out" | "reserved"
      work_shift: "day" | "night"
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  TableName extends DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never = never,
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
  EnumName extends DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never = never,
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
  CompositeTypeName extends PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never = never,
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
      activity_action: [
        "gate_in",
        "gate_out",
        "reserve",
        "unreserve",
        "demurrage_collected",
        "inspection_cancelled",
        "container_renamed",
        "container_edited",
        "booking_edited",
        "demurrage_transferred",
        "payment_voided",
        "transfer_voided",
        "transfer_edited",
        "month_closed",
        "month_reopened",
        "cash_counted",
        "cash_recounted",
        "port_data_imported",
        "port_list_overridden",
        "container_deleted",
      ],
      app_role: [
        "admin",
        "user",
        "super_admin",
        "inspector",
        "line_rep",
        "manufacturer_rep",
        "read_only_admin",
      ],
      container_status: ["in-yard", "out", "reserved"],
      work_shift: ["day", "night"],
    },
  },
} as const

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
      attendance: {
        Row: {
          id: string
          recording_url: string | null
          reviewed_at: string | null
          session_id: string
          song_id: string | null
          status: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          submitted_at: string | null
          teacher_comment: string | null
        }
        Insert: {
          id?: string
          recording_url?: string | null
          reviewed_at?: string | null
          session_id: string
          song_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id: string
          submitted_at?: string | null
          teacher_comment?: string | null
        }
        Update: {
          id?: string
          recording_url?: string | null
          reviewed_at?: string | null
          session_id?: string
          song_id?: string | null
          status?: Database["public"]["Enums"]["attendance_status"]
          student_id?: string
          submitted_at?: string | null
          teacher_comment?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "attendance_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "attendance_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_coursework: {
        Row: {
          batch_id: string
          id: string
          is_unlocked: boolean
          song_id: string
          sort_order: number
          updated_at: string
        }
        Insert: {
          batch_id: string
          id?: string
          is_unlocked?: boolean
          song_id: string
          sort_order?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string
          id?: string
          is_unlocked?: boolean
          song_id?: string
          sort_order?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_coursework_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_plan_shifts: {
        Row: {
          batch_id: string
          created_at: string
          created_by: string | null
          id: string
          reason: string | null
          weeks: number
        }
        Insert: {
          batch_id: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          weeks?: number
        }
        Update: {
          batch_id?: string
          created_at?: string
          created_by?: string | null
          id?: string
          reason?: string | null
          weeks?: number
        }
        Relationships: [
          {
            foreignKeyName: "batch_plan_shifts_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batch_settings: {
        Row: {
          batch_id: string
          course_start_date: string | null
          songs_per_day: number[] | null
          songs_per_session: number
          updated_at: string
        }
        Insert: {
          batch_id: string
          course_start_date?: string | null
          songs_per_day?: number[] | null
          songs_per_session?: number
          updated_at?: string
        }
        Update: {
          batch_id?: string
          course_start_date?: string | null
          songs_per_day?: number[] | null
          songs_per_session?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "batch_settings_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: true
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
        ]
      }
      batches: {
        Row: {
          code: string | null
          day_of_week: number
          duration_min: number
          id: string
          instrument_id: string
          is_active: boolean
          location_id: string
          max_students: number
          photo_path: string | null
          photo_taken_on: string | null
          semester_end: string | null
          semester_start: string | null
          start_time: string
          teacher_id: string | null
        }
        Insert: {
          code?: string | null
          day_of_week: number
          duration_min?: number
          id?: string
          instrument_id: string
          is_active?: boolean
          location_id: string
          max_students?: number
          photo_path?: string | null
          photo_taken_on?: string | null
          semester_end?: string | null
          semester_start?: string | null
          start_time: string
          teacher_id?: string | null
        }
        Update: {
          code?: string | null
          day_of_week?: number
          duration_min?: number
          id?: string
          instrument_id?: string
          is_active?: boolean
          location_id?: string
          max_students?: number
          photo_path?: string | null
          photo_taken_on?: string | null
          semester_end?: string | null
          semester_start?: string | null
          start_time?: string
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "batches_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batches_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "batches_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      course_plan_days: {
        Row: {
          bonus_instruction: string
          class_topic: string | null
          day_number: number
          focus_instruction: string
          focus_song_id: string | null
          id: string
          instrument: string
          tier: string
          updated_at: string
          video_ids: string[]
          video_notes: Json
          warmup_instruction: string
          week_number: number
        }
        Insert: {
          bonus_instruction?: string
          class_topic?: string | null
          day_number: number
          focus_instruction?: string
          focus_song_id?: string | null
          id?: string
          instrument?: string
          tier?: string
          updated_at?: string
          video_ids?: string[]
          video_notes?: Json
          warmup_instruction?: string
          week_number: number
        }
        Update: {
          bonus_instruction?: string
          class_topic?: string | null
          day_number?: number
          focus_instruction?: string
          focus_song_id?: string | null
          id?: string
          instrument?: string
          tier?: string
          updated_at?: string
          video_ids?: string[]
          video_notes?: Json
          warmup_instruction?: string
          week_number?: number
        }
        Relationships: []
      }
      course_plan_settings: {
        Row: {
          instrument: string
          title: string
          updated_at: string
          week_one_start: string | null
        }
        Insert: {
          instrument?: string
          title?: string
          updated_at?: string
          week_one_start?: string | null
        }
        Update: {
          instrument?: string
          title?: string
          updated_at?: string
          week_one_start?: string | null
        }
        Relationships: []
      }
      course_video_archive: {
        Row: {
          archived_at: string
          id: string
          storage_path: string
          title: string
          video_id: string
        }
        Insert: {
          archived_at?: string
          id?: string
          storage_path: string
          title: string
          video_id: string
        }
        Update: {
          archived_at?: string
          id?: string
          storage_path?: string
          title?: string
          video_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "course_video_archive_video_id_fkey"
            columns: ["video_id"]
            isOneToOne: false
            referencedRelation: "course_videos"
            referencedColumns: ["id"]
          },
        ]
      }
      course_videos: {
        Row: {
          created_at: string
          description: string | null
          id: string
          instrument: string
          kind: string
          song_id: string | null
          sort_order: number
          storage_path: string
          title: string
        }
        Insert: {
          created_at?: string
          description?: string | null
          id?: string
          instrument?: string
          kind?: string
          song_id?: string | null
          sort_order?: number
          storage_path: string
          title: string
        }
        Update: {
          created_at?: string
          description?: string | null
          id?: string
          instrument?: string
          kind?: string
          song_id?: string | null
          sort_order?: number
          storage_path?: string
          title?: string
        }
        Relationships: []
      }
      enquiries: {
        Row: {
          category: string | null
          course: string | null
          created_at: string
          follow_up_on: string | null
          id: string
          kid_age: number | null
          last_contact_at: string | null
          name: string
          notes: string | null
          phone: string | null
          phone_key: string | null
          source: string | null
          status: string
          student_id: string | null
          updated_at: string
        }
        Insert: {
          category?: string | null
          course?: string | null
          created_at?: string
          follow_up_on?: string | null
          id?: string
          kid_age?: number | null
          last_contact_at?: string | null
          name: string
          notes?: string | null
          phone?: string | null
          phone_key?: string | null
          source?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
        }
        Update: {
          category?: string | null
          course?: string | null
          created_at?: string
          follow_up_on?: string | null
          id?: string
          kid_age?: number | null
          last_contact_at?: string | null
          name?: string
          notes?: string | null
          phone?: string | null
          phone_key?: string | null
          source?: string | null
          status?: string
          student_id?: string | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiries_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      enquiry_activity: {
        Row: {
          at: string
          body: string | null
          by_user: string | null
          enquiry_id: string
          id: string
          kind: string
        }
        Insert: {
          at?: string
          body?: string | null
          by_user?: string | null
          enquiry_id: string
          id?: string
          kind: string
        }
        Update: {
          at?: string
          body?: string | null
          by_user?: string | null
          enquiry_id?: string
          id?: string
          kind?: string
        }
        Relationships: [
          {
            foreignKeyName: "enquiry_activity_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
        ]
      }
      enrollments: {
        Row: {
          batch_id: string
          enrolled_on: string
          id: string
          leave_reason: string | null
          left_on: string | null
          status: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
        }
        Insert: {
          batch_id: string
          enrolled_on?: string
          id?: string
          leave_reason?: string | null
          left_on?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id: string
        }
        Update: {
          batch_id?: string
          enrolled_on?: string
          id?: string
          leave_reason?: string | null
          left_on?: string | null
          status?: Database["public"]["Enums"]["enrollment_status"]
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "enrollments_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "enrollments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      expenses: {
        Row: {
          amount: number
          category: Database["public"]["Enums"]["expense_category"]
          id: string
          incurred_on: string
          location_id: string | null
          notes: string | null
        }
        Insert: {
          amount: number
          category?: Database["public"]["Enums"]["expense_category"]
          id?: string
          incurred_on?: string
          location_id?: string | null
          notes?: string | null
        }
        Update: {
          amount?: number
          category?: Database["public"]["Enums"]["expense_category"]
          id?: string
          incurred_on?: string
          location_id?: string | null
          notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "expenses_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      foundation_progress: {
        Row: {
          completed_at: string
          foundation_id: string
          id: string
          student_id: string
        }
        Insert: {
          completed_at?: string
          foundation_id: string
          id?: string
          student_id: string
        }
        Update: {
          completed_at?: string
          foundation_id?: string
          id?: string
          student_id?: string
        }
        Relationships: []
      }
      instruments: {
        Row: {
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      locations: {
        Row: {
          address: string | null
          city: string | null
          created_at: string
          id: string
          is_active: boolean
          name: string
        }
        Insert: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name: string
        }
        Update: {
          address?: string | null
          city?: string | null
          created_at?: string
          id?: string
          is_active?: boolean
          name?: string
        }
        Relationships: []
      }
      payments: {
        Row: {
          amount: number
          created_at: string
          id: string
          method: Database["public"]["Enums"]["payment_method"] | null
          notes: string | null
          paid_on: string | null
          period_end: string | null
          period_start: string | null
          status: Database["public"]["Enums"]["payment_status"]
          student_id: string
        }
        Insert: {
          amount: number
          created_at?: string
          id?: string
          method?: Database["public"]["Enums"]["payment_method"] | null
          notes?: string | null
          paid_on?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id: string
        }
        Update: {
          amount?: number
          created_at?: string
          id?: string
          method?: Database["public"]["Enums"]["payment_method"] | null
          notes?: string | null
          paid_on?: string | null
          period_end?: string | null
          period_start?: string | null
          status?: Database["public"]["Enums"]["payment_status"]
          student_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "payments_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      pending_roles: {
        Row: {
          created_at: string
          email: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Insert: {
          created_at?: string
          email: string
          role: Database["public"]["Enums"]["app_role"]
        }
        Update: {
          created_at?: string
          email?: string
          role?: Database["public"]["Enums"]["app_role"]
        }
        Relationships: []
      }
      practice_logs: {
        Row: {
          acknowledged_at: string | null
          check_in: Database["public"]["Enums"]["practice_check_in"] | null
          created_at: string
          duration_min: number
          id: string
          played_on: string
          recording_url: string | null
          self_rated_badge: number | null
          shared_with_teacher: boolean
          song_id: string
          student_id: string
          tuning_check_completed: boolean
        }
        Insert: {
          acknowledged_at?: string | null
          check_in?: Database["public"]["Enums"]["practice_check_in"] | null
          created_at?: string
          duration_min?: number
          id?: string
          played_on?: string
          recording_url?: string | null
          self_rated_badge?: number | null
          shared_with_teacher?: boolean
          song_id: string
          student_id: string
          tuning_check_completed?: boolean
        }
        Update: {
          acknowledged_at?: string | null
          check_in?: Database["public"]["Enums"]["practice_check_in"] | null
          created_at?: string
          duration_min?: number
          id?: string
          played_on?: string
          recording_url?: string | null
          self_rated_badge?: number | null
          shared_with_teacher?: boolean
          song_id?: string
          student_id?: string
          tuning_check_completed?: boolean
        }
        Relationships: [
          {
            foreignKeyName: "practice_logs_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      practice_notification_deliveries: {
        Row: {
          id: string
          kind: string
          local_date: string
          sent_at: string
          session_id: string
          subscription_id: string
          user_id: string
        }
        Insert: {
          id?: string
          kind: string
          local_date: string
          sent_at?: string
          session_id: string
          subscription_id: string
          user_id: string
        }
        Update: {
          id?: string
          kind?: string
          local_date?: string
          sent_at?: string
          session_id?: string
          subscription_id?: string
          user_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "practice_notification_deliveries_session_id_fkey"
            columns: ["session_id"]
            isOneToOne: false
            referencedRelation: "weekly_plan_sessions"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "practice_notification_deliveries_subscription_id_fkey"
            columns: ["subscription_id"]
            isOneToOne: false
            referencedRelation: "push_subscriptions"
            referencedColumns: ["id"]
          },
        ]
      }
      push_subscriptions: {
        Row: {
          auth: string
          created_at: string
          enabled: boolean
          endpoint: string
          id: string
          p256dh: string
          timezone: string
          updated_at: string
          user_id: string
        }
        Insert: {
          auth: string
          created_at?: string
          enabled?: boolean
          endpoint: string
          id?: string
          p256dh: string
          timezone?: string
          updated_at?: string
          user_id: string
        }
        Update: {
          auth?: string
          created_at?: string
          enabled?: boolean
          endpoint?: string
          id?: string
          p256dh?: string
          timezone?: string
          updated_at?: string
          user_id?: string
        }
        Relationships: []
      }
      room_plan_classes: {
        Row: {
          created_at: string
          day_of_week: number
          duration_min: number
          id: string
          instrument: string | null
          is_active: boolean
          location_id: string
          source: string | null
          start_time: string
          student_names: string[]
          teacher_name: string
        }
        Insert: {
          created_at?: string
          day_of_week: number
          duration_min?: number
          id?: string
          instrument?: string | null
          is_active?: boolean
          location_id: string
          source?: string | null
          start_time: string
          student_names?: string[]
          teacher_name: string
        }
        Update: {
          created_at?: string
          day_of_week?: number
          duration_min?: number
          id?: string
          instrument?: string | null
          is_active?: boolean
          location_id?: string
          source?: string | null
          start_time?: string
          student_names?: string[]
          teacher_name?: string
        }
        Relationships: [
          {
            foreignKeyName: "room_plan_classes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
        ]
      }
      room_usage_months: {
        Row: {
          classes: number
          month: string
          room_name: string
          saved_at: string
          scope: string
          seat_hours_filled: number
          seat_hours_open: number
          students: number
        }
        Insert: {
          classes: number
          month: string
          room_name: string
          saved_at?: string
          scope: string
          seat_hours_filled: number
          seat_hours_open: number
          students: number
        }
        Update: {
          classes?: number
          month?: string
          room_name?: string
          saved_at?: string
          scope?: string
          seat_hours_filled?: number
          seat_hours_open?: number
          students?: number
        }
        Relationships: []
      }
      sessions: {
        Row: {
          batch_id: string
          completed_at: string | null
          covered_tags: string[]
          duration_min: number | null
          id: string
          scheduled_date: string
          start_time: string | null
          status: Database["public"]["Enums"]["session_status"]
          teacher_notes: string | null
        }
        Insert: {
          batch_id: string
          completed_at?: string | null
          covered_tags?: string[]
          duration_min?: number | null
          id?: string
          scheduled_date: string
          start_time?: string | null
          status?: Database["public"]["Enums"]["session_status"]
          teacher_notes?: string | null
        }
        Update: {
          batch_id?: string
          completed_at?: string | null
          covered_tags?: string[]
          duration_min?: number | null
          id?: string
          scheduled_date?: string
          start_time?: string | null
          status?: Database["public"]["Enums"]["session_status"]
          teacher_notes?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "sessions_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
        ]
      }
      song_progress: {
        Row: {
          id: string
          last_practiced: string | null
          last_updated: string
          self_badge: number | null
          song_id: string
          student_id: string
          teacher_badge: number | null
        }
        Insert: {
          id?: string
          last_practiced?: string | null
          last_updated?: string
          self_badge?: number | null
          song_id: string
          student_id: string
          teacher_badge?: number | null
        }
        Update: {
          id?: string
          last_practiced?: string | null
          last_updated?: string
          self_badge?: number | null
          song_id?: string
          student_id?: string
          teacher_badge?: number | null
        }
        Relationships: [
          {
            foreignKeyName: "song_progress_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      songs: {
        Row: {
          artist: string | null
          bpm: number | null
          chords: string[]
          created_at: string
          daily_target: number
          difficulty: string
          id: string
          instrument: string
          is_active: boolean
          is_fingerstyle: boolean
          new_chord: string | null
          sort_order: number
          state: string
          strum: string | null
          strum_note: string | null
          target_approvals: number
          title: string
          track_num: number | null
          updated_at: string
        }
        Insert: {
          artist?: string | null
          bpm?: number | null
          chords?: string[]
          created_at?: string
          daily_target?: number
          difficulty?: string
          id: string
          instrument?: string
          is_active?: boolean
          is_fingerstyle?: boolean
          new_chord?: string | null
          sort_order?: number
          state?: string
          strum?: string | null
          strum_note?: string | null
          target_approvals?: number
          title: string
          track_num?: number | null
          updated_at?: string
        }
        Update: {
          artist?: string | null
          bpm?: number | null
          chords?: string[]
          created_at?: string
          daily_target?: number
          difficulty?: string
          id?: string
          instrument?: string
          is_active?: boolean
          is_fingerstyle?: boolean
          new_chord?: string | null
          sort_order?: number
          state?: string
          strum?: string | null
          strum_note?: string | null
          target_approvals?: number
          title?: string
          track_num?: number | null
          updated_at?: string
        }
        Relationships: []
      }
      students: {
        Row: {
          created_at: string
          email: string | null
          fee_amount: number
          fee_cycle: Database["public"]["Enums"]["fee_cycle"]
          fee_start_date: string | null
          id: string
          is_active: boolean
          joined_on: string
          login_username: string | null
          name: string
          parent_name: string | null
          phone: string | null
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          fee_amount?: number
          fee_cycle?: Database["public"]["Enums"]["fee_cycle"]
          fee_start_date?: string | null
          id?: string
          is_active?: boolean
          joined_on?: string
          login_username?: string | null
          name: string
          parent_name?: string | null
          phone?: string | null
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          fee_amount?: number
          fee_cycle?: Database["public"]["Enums"]["fee_cycle"]
          fee_start_date?: string | null
          id?: string
          is_active?: boolean
          joined_on?: string
          login_username?: string | null
          name?: string
          parent_name?: string | null
          phone?: string | null
          user_id?: string | null
        }
        Relationships: []
      }
      teacher_payouts: {
        Row: {
          adjustment: number
          calculated: number
          created_at: string
          final: number
          hours: number
          id: string
          marked_paid_by: string | null
          month: string
          paid_on: string | null
          sessions: number
          teacher_id: string
        }
        Insert: {
          adjustment?: number
          calculated?: number
          created_at?: string
          final?: number
          hours?: number
          id?: string
          marked_paid_by?: string | null
          month: string
          paid_on?: string | null
          sessions?: number
          teacher_id: string
        }
        Update: {
          adjustment?: number
          calculated?: number
          created_at?: string
          final?: number
          hours?: number
          id?: string
          marked_paid_by?: string | null
          month?: string
          paid_on?: string | null
          sessions?: number
          teacher_id?: string
        }
        Relationships: []
      }
      teachers: {
        Row: {
          created_at: string
          email: string | null
          id: string
          instruments: string[]
          is_active: boolean
          name: string
          payment_type: Database["public"]["Enums"]["payment_type"]
          payout_cycle: string
          phone: string | null
          rate: number
          user_id: string | null
        }
        Insert: {
          created_at?: string
          email?: string | null
          id?: string
          instruments?: string[]
          is_active?: boolean
          name: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          payout_cycle?: string
          phone?: string | null
          rate?: number
          user_id?: string | null
        }
        Update: {
          created_at?: string
          email?: string | null
          id?: string
          instruments?: string[]
          is_active?: boolean
          name?: string
          payment_type?: Database["public"]["Enums"]["payment_type"]
          payout_cycle?: string
          phone?: string | null
          rate?: number
          user_id?: string | null
        }
        Relationships: []
      }
      user_profiles: {
        Row: {
          email: string | null
          last_seen_at: string | null
          name: string | null
          updated_at: string
          user_id: string
        }
        Insert: {
          email?: string | null
          last_seen_at?: string | null
          name?: string | null
          updated_at?: string
          user_id: string
        }
        Update: {
          email?: string | null
          last_seen_at?: string | null
          name?: string | null
          updated_at?: string
          user_id?: string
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
      weekly_plan_sessions: {
        Row: {
          bonus_completed: boolean
          bonus_instruction: string
          bonus_song_id: string | null
          bonus_target_min: number
          bonus_type: Database["public"]["Enums"]["bonus_type"]
          completed_at: string | null
          created_at: string
          focus_completed: boolean
          focus_instruction: string
          focus_song_id: string
          focus_target_min: number
          generated_at: string
          id: string
          scheduled_date: string
          session_index: number
          session_type: Database["public"]["Enums"]["session_kind"]
          student_id: string
          updated_at: string
          warmup_completed: boolean
          warmup_instruction: string
          warmup_song_id: string | null
          warmup_target_min: number
          week_start: string
        }
        Insert: {
          bonus_completed?: boolean
          bonus_instruction?: string
          bonus_song_id?: string | null
          bonus_target_min?: number
          bonus_type?: Database["public"]["Enums"]["bonus_type"]
          completed_at?: string | null
          created_at?: string
          focus_completed?: boolean
          focus_instruction?: string
          focus_song_id: string
          focus_target_min?: number
          generated_at?: string
          id?: string
          scheduled_date: string
          session_index: number
          session_type?: Database["public"]["Enums"]["session_kind"]
          student_id: string
          updated_at?: string
          warmup_completed?: boolean
          warmup_instruction?: string
          warmup_song_id?: string | null
          warmup_target_min?: number
          week_start: string
        }
        Update: {
          bonus_completed?: boolean
          bonus_instruction?: string
          bonus_song_id?: string | null
          bonus_target_min?: number
          bonus_type?: Database["public"]["Enums"]["bonus_type"]
          completed_at?: string | null
          created_at?: string
          focus_completed?: boolean
          focus_instruction?: string
          focus_song_id?: string
          focus_target_min?: number
          generated_at?: string
          id?: string
          scheduled_date?: string
          session_index?: number
          session_type?: Database["public"]["Enums"]["session_kind"]
          student_id?: string
          updated_at?: string
          warmup_completed?: boolean
          warmup_instruction?: string
          warmup_song_id?: string | null
          warmup_target_min?: number
          week_start?: string
        }
        Relationships: []
      }
      whatsapp_broadcast_recipients: {
        Row: {
          broadcast_id: string
          enquiry_id: string | null
          error: string | null
          id: string
          name: string | null
          phone: string
          sent_at: string
          status: string
          student_id: string | null
          wamid: string | null
        }
        Insert: {
          broadcast_id: string
          enquiry_id?: string | null
          error?: string | null
          id?: string
          name?: string | null
          phone: string
          sent_at?: string
          status: string
          student_id?: string | null
          wamid?: string | null
        }
        Update: {
          broadcast_id?: string
          enquiry_id?: string | null
          error?: string | null
          id?: string
          name?: string | null
          phone?: string
          sent_at?: string
          status?: string
          student_id?: string | null
          wamid?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_broadcasts"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_broadcast_recipients_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "whatsapp_broadcast_recipients_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_broadcasts: {
        Row: {
          created_at: string
          created_by: string | null
          failed: number
          id: string
          language: string
          preview: string | null
          sent: number
          template_name: string
          total: number
        }
        Insert: {
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language: string
          preview?: string | null
          sent?: number
          template_name: string
          total?: number
        }
        Update: {
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language?: string
          preview?: string | null
          sent?: number
          template_name?: string
          total?: number
        }
        Relationships: []
      }
      whatsapp_connection: {
        Row: {
          connected_at: string
          contacts_synced_at: string | null
          disconnected_at: string | null
          display_phone: string | null
          history_synced_at: string | null
          id: string
          phone_number_id: string
          sync_error: string | null
          verified_name: string | null
          waba_id: string
        }
        Insert: {
          connected_at?: string
          contacts_synced_at?: string | null
          disconnected_at?: string | null
          display_phone?: string | null
          history_synced_at?: string | null
          id?: string
          phone_number_id: string
          sync_error?: string | null
          verified_name?: string | null
          waba_id: string
        }
        Update: {
          connected_at?: string
          contacts_synced_at?: string | null
          disconnected_at?: string | null
          display_phone?: string | null
          history_synced_at?: string | null
          id?: string
          phone_number_id?: string
          sync_error?: string | null
          verified_name?: string | null
          waba_id?: string
        }
        Relationships: []
      }
      whatsapp_contacts: {
        Row: {
          name: string | null
          phone: string
          phone_key: string
          updated_at: string
        }
        Insert: {
          name?: string | null
          phone: string
          phone_key: string
          updated_at?: string
        }
        Update: {
          name?: string | null
          phone?: string
          phone_key?: string
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_messages: {
        Row: {
          body: string | null
          contact_name: string | null
          contact_phone: string
          direction: string
          id: string
          kind: string
          phone_key: string | null
          phone_number_id: string
          raw: Json | null
          sent_at: string
          source: string
          wamid: string
        }
        Insert: {
          body?: string | null
          contact_name?: string | null
          contact_phone: string
          direction: string
          id?: string
          kind?: string
          phone_key?: string | null
          phone_number_id: string
          raw?: Json | null
          sent_at: string
          source?: string
          wamid: string
        }
        Update: {
          body?: string | null
          contact_name?: string | null
          contact_phone?: string
          direction?: string
          id?: string
          kind?: string
          phone_key?: string | null
          phone_number_id?: string
          raw?: Json | null
          sent_at?: string
          source?: string
          wamid?: string
        }
        Relationships: []
      }
      whatsapp_statuses: {
        Row: {
          at: string
          error: string | null
          error_code: number | null
          phone_number_id: string
          received_at: string
          status: string
          wamid: string
        }
        Insert: {
          at: string
          error?: string | null
          error_code?: number | null
          phone_number_id: string
          received_at?: string
          status: string
          wamid: string
        }
        Update: {
          at?: string
          error?: string | null
          error_code?: number | null
          phone_number_id?: string
          received_at?: string
          status?: string
          wamid?: string
        }
        Relationships: []
      }
      whatsapp_tokens: {
        Row: {
          access_token: string
          phone_number_id: string
          saved_at: string
        }
        Insert: {
          access_token: string
          phone_number_id: string
          saved_at?: string
        }
        Update: {
          access_token?: string
          phone_number_id?: string
          saved_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_tokens_phone_number_id_fkey"
            columns: ["phone_number_id"]
            isOneToOne: true
            referencedRelation: "whatsapp_connection"
            referencedColumns: ["phone_number_id"]
          },
        ]
      }
    }
    Views: {
      whatsapp_broadcast_counts: {
        Row: {
          broadcast_id: string | null
          failed: number | null
          reached: number | null
          read: number | null
          waiting: number | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_broadcast_outcomes: {
        Row: {
          broadcast_id: string | null
          error: string | null
          error_code: number | null
          id: string | null
          name: string | null
          outcome: string | null
          phone: string | null
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_broadcast_recipients_broadcast_id_fkey"
            columns: ["broadcast_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_broadcasts"
            referencedColumns: ["id"]
          },
        ]
      }
    }
    Functions: {
      class_photo_batch: { Args: { _name: string }; Returns: string }
      class_session_counts: {
        Args: { _student_id?: string }
        Returns: {
          display_name: string
          is_me: boolean
          sessions: number
          student_id: string
        }[]
      }
      complete_practice_segment: {
        Args: { p_segment: string; p_session_id: string }
        Returns: {
          bonus_completed: boolean
          bonus_instruction: string
          bonus_song_id: string | null
          bonus_target_min: number
          bonus_type: Database["public"]["Enums"]["bonus_type"]
          completed_at: string | null
          created_at: string
          focus_completed: boolean
          focus_instruction: string
          focus_song_id: string
          focus_target_min: number
          generated_at: string
          id: string
          scheduled_date: string
          session_index: number
          session_type: Database["public"]["Enums"]["session_kind"]
          student_id: string
          updated_at: string
          warmup_completed: boolean
          warmup_instruction: string
          warmup_song_id: string | null
          warmup_target_min: number
          week_start: string
        }
        SetofOptions: {
          from: "*"
          to: "weekly_plan_sessions"
          isOneToOne: true
          isSetofReturn: false
        }
      }
      current_user_role: {
        Args: never
        Returns: Database["public"]["Enums"]["app_role"]
      }
      end_class: {
        Args: {
          p_attendance?: Json
          p_badges?: Json
          p_batch_id: string
          p_scheduled_date: string
          p_session_id?: string
          p_teacher_notes: string
        }
        Returns: string
      }
      generate_sessions_for_batch: {
        Args: { _batch_id: string }
        Returns: undefined
      }
      get_batch_shift_weeks: { Args: { _batch_id: string }; Returns: number }
      get_student_last_seen: { Args: { _student_id: string }; Returns: string }
      has_role: {
        Args: {
          _role: Database["public"]["Enums"]["app_role"]
          _user_id: string
        }
        Returns: boolean
      }
      invoke_practice_notification_sender: { Args: never; Returns: number }
      is_student_in_batch: {
        Args: { _batch_id: string; _user_id: string }
        Returns: boolean
      }
      is_student_in_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_teacher_of_batch: {
        Args: { _batch_id: string; _user_id: string }
        Returns: boolean
      }
      is_teacher_of_session: {
        Args: { _session_id: string; _user_id: string }
        Returns: boolean
      }
      is_teacher_of_student: {
        Args: { _student_id: string; _user_id: string }
        Returns: boolean
      }
      mark_app_open: { Args: never; Returns: undefined }
      replace_course_video: {
        Args: { _storage_path: string; _title: string; _video_id: string }
        Returns: undefined
      }
      restore_course_video: {
        Args: { _archive_id: string }
        Returns: undefined
      }
      save_room_usage_month: { Args: { p_month?: string }; Returns: undefined }
      set_class_photo: {
        Args: { _batch_id: string; _path: string; _taken_on?: string }
        Returns: undefined
      }
      set_user_role: {
        Args: {
          p_role: Database["public"]["Enums"]["app_role"]
          p_user_id: string
        }
        Returns: undefined
      }
      teaches_batch: { Args: { _batch_id: string }; Returns: boolean }
    }
    Enums: {
      app_role: "admin" | "teacher" | "student"
      attendance_status: "present" | "late" | "absent"
      bonus_type:
        | "callback_song"
        | "mini_challenge"
        | "jam"
        | "foundation_refresh"
      enrollment_status: "active" | "paused" | "dropped"
      expense_category:
        | "rent"
        | "utilities"
        | "equipment"
        | "marketing"
        | "misc"
        | "gst"
        | "subscriptions"
        | "salary"
        | "instrument_purchase"
      fee_cycle: "monthly" | "quarterly" | "semester"
      payment_method: "cash" | "upi" | "card" | "bank"
      payment_status: "paid" | "pending" | "overdue"
      payment_type: "per_hour" | "per_session" | "fixed_monthly"
      practice_check_in: "nailed" | "got_through" | "need_help"
      session_kind: "build" | "flow" | "stretch"
      session_status: "upcoming" | "completed" | "cancelled"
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
      app_role: ["admin", "teacher", "student"],
      attendance_status: ["present", "late", "absent"],
      bonus_type: [
        "callback_song",
        "mini_challenge",
        "jam",
        "foundation_refresh",
      ],
      enrollment_status: ["active", "paused", "dropped"],
      expense_category: [
        "rent",
        "utilities",
        "equipment",
        "marketing",
        "misc",
        "gst",
        "subscriptions",
        "salary",
        "instrument_purchase",
      ],
      fee_cycle: ["monthly", "quarterly", "semester"],
      payment_method: ["cash", "upi", "card", "bank"],
      payment_status: ["paid", "pending", "overdue"],
      payment_type: ["per_hour", "per_session", "fixed_monthly"],
      practice_check_in: ["nailed", "got_through", "need_help"],
      session_kind: ["build", "flow", "stretch"],
      session_status: ["upcoming", "completed", "cancelled"],
    },
  },
} as const

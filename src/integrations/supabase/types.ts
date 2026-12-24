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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
          audience: string | null
          code: string | null
          day_of_week: number
          duration_min: number
          id: string
          instrument_id: string
          is_active: boolean
          level: string | null
          location_id: string
          max_age: number | null
          max_students: number
          min_age: number | null
          on_website: boolean
          open_for_booking: boolean
          release_in_halves: boolean
          photo_path: string | null
          photo_taken_on: string | null
          semester_end: string | null
          semester_start: string | null
          start_time: string
          teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience?: string | null
          code?: string | null
          day_of_week: number
          duration_min?: number
          id?: string
          instrument_id: string
          is_active?: boolean
          level?: string | null
          location_id: string
          max_age?: number | null
          max_students?: number
          min_age?: number | null
          on_website?: boolean
          open_for_booking?: boolean
          release_in_halves?: boolean
          photo_path?: string | null
          photo_taken_on?: string | null
          semester_end?: string | null
          semester_start?: string | null
          start_time: string
          teacher_id?: string | null
        }
        Update: {
          audience?: string | null
          code?: string | null
          day_of_week?: number
          duration_min?: number
          id?: string
          instrument_id?: string
          is_active?: boolean
          level?: string | null
          location_id?: string
          max_age?: number | null
          max_students?: number
          min_age?: number | null
          on_website?: boolean
          open_for_booking?: boolean
          release_in_halves?: boolean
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
          video_notes: NonNullable<Json>
          warmup_instruction: string
          week_number: number
        }
        ComputedFields: never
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
          video_notes?: NonNullable<Json>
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
          video_notes?: NonNullable<Json>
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
          phone_key?: never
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
          phone_key?: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
      trial_bookings: {
        Row: {
          booked_by: string | null
          cancelled_at: string | null
          category: string | null
          created_at: string
          enquiry_id: string | null
          id: string
          kid_age: number | null
          name: string
          notes: string | null
          phone: string
          phone_key: string | null
          source: string
          status: string
          trial_id: string
        }
        ComputedFields: never
        Insert: {
          booked_by?: string | null
          cancelled_at?: string | null
          category?: string | null
          created_at?: string
          enquiry_id?: string | null
          id?: string
          kid_age?: number | null
          name: string
          notes?: string | null
          phone: string
          phone_key?: never
          source: string
          status?: string
          trial_id: string
        }
        Update: {
          booked_by?: string | null
          cancelled_at?: string | null
          category?: string | null
          created_at?: string
          enquiry_id?: string | null
          id?: string
          kid_age?: number | null
          name?: string
          notes?: string | null
          phone?: string
          phone_key?: never
          source?: string
          status?: string
          trial_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "trial_bookings_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_bookings_trial_id_fkey"
            columns: ["trial_id"]
            isOneToOne: false
            referencedRelation: "trial_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      trial_classes: {
        Row: {
          audience: string | null
          created_at: string
          duration_min: number
          id: string
          instrument_id: string
          is_open: boolean
          location_id: string | null
          max_age: number | null
          min_age: number | null
          notes: string | null
          places: number
          starts_at: string
          teacher_id: string | null
        }
        ComputedFields: never
        Insert: {
          audience?: string | null
          created_at?: string
          duration_min?: number
          id?: string
          instrument_id: string
          is_open?: boolean
          location_id?: string | null
          max_age?: number | null
          min_age?: number | null
          notes?: string | null
          places?: number
          starts_at: string
          teacher_id?: string | null
        }
        Update: {
          audience?: string | null
          created_at?: string
          duration_min?: number
          id?: string
          instrument_id?: string
          is_open?: boolean
          location_id?: string | null
          max_age?: number | null
          min_age?: number | null
          notes?: string | null
          places?: number
          starts_at?: string
          teacher_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "trial_classes_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: false
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_classes_location_id_fkey"
            columns: ["location_id"]
            isOneToOne: false
            referencedRelation: "locations"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "trial_classes_teacher_id_fkey"
            columns: ["teacher_id"]
            isOneToOne: false
            referencedRelation: "teachers"
            referencedColumns: ["id"]
          },
        ]
      }
      user_profiles: {
        Row: {
          email: string | null
          last_seen_at: string | null
          name: string | null
          updated_at: string
          user_id: string
        }
        ComputedFields: never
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
      website_bookings: {
        Row: {
          age_group: string | null
          amount: number
          batch_id: string | null
          created_at: string
          currency: string
          email: string | null
          enquiry_id: string | null
          id: string
          initial_password: string | null
          kind: string
          notes: string | null
          paid_at: string | null
          parent_name: string | null
          phone: string
          razorpay_order_id: string | null
          razorpay_payment_id: string | null
          status: string
          student_age: number | null
          student_id: string | null
          student_name: string
          trial_class_id: string | null
          username: string | null
        }
        ComputedFields: never
        Insert: {
          age_group?: string | null
          amount: number
          batch_id?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          enquiry_id?: string | null
          id?: string
          initial_password?: string | null
          kind?: string
          notes?: string | null
          paid_at?: string | null
          parent_name?: string | null
          phone: string
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          student_age?: number | null
          student_id?: string | null
          student_name: string
          trial_class_id?: string | null
          username?: string | null
        }
        Update: {
          age_group?: string | null
          amount?: number
          batch_id?: string | null
          created_at?: string
          currency?: string
          email?: string | null
          enquiry_id?: string | null
          id?: string
          initial_password?: string | null
          kind?: string
          notes?: string | null
          paid_at?: string | null
          parent_name?: string | null
          phone?: string
          razorpay_order_id?: string | null
          razorpay_payment_id?: string | null
          status?: string
          student_age?: number | null
          student_id?: string | null
          student_name?: string
          trial_class_id?: string | null
          username?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "website_bookings_batch_id_fkey"
            columns: ["batch_id"]
            isOneToOne: false
            referencedRelation: "batches"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "website_bookings_enquiry_id_fkey"
            columns: ["enquiry_id"]
            isOneToOne: false
            referencedRelation: "enquiries"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "website_bookings_student_id_fkey"
            columns: ["student_id"]
            isOneToOne: false
            referencedRelation: "students"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "website_bookings_trial_class_id_fkey"
            columns: ["trial_class_id"]
            isOneToOne: false
            referencedRelation: "trial_classes"
            referencedColumns: ["id"]
          },
        ]
      }
      website_fees: {
        Row: {
          amount: number | null
          fee_cycle: Database["public"]["Enums"]["fee_cycle"]
          instrument_id: string
          is_active: boolean
          registration_fee: number
          trial_fee: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          amount?: number | null
          fee_cycle?: Database["public"]["Enums"]["fee_cycle"]
          instrument_id: string
          is_active?: boolean
          registration_fee?: number
          trial_fee?: number | null
          updated_at?: string
        }
        Update: {
          amount?: number | null
          fee_cycle?: Database["public"]["Enums"]["fee_cycle"]
          instrument_id?: string
          is_active?: boolean
          registration_fee?: number
          trial_fee?: number | null
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: "website_fees_instrument_id_fkey"
            columns: ["instrument_id"]
            isOneToOne: true
            referencedRelation: "instruments"
            referencedColumns: ["id"]
          },
        ]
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
        ComputedFields: never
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
        ComputedFields: never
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
          campaign_id: string | null
          created_at: string
          created_by: string | null
          failed: number
          id: string
          language: string
          picture_path: string | null
          preview: string | null
          sent: number
          template_name: string
          total: number
        }
        ComputedFields: never
        Insert: {
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language: string
          picture_path?: string | null
          preview?: string | null
          sent?: number
          template_name: string
          total?: number
        }
        Update: {
          campaign_id?: string | null
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language?: string
          picture_path?: string | null
          preview?: string | null
          sent?: number
          template_name?: string
          total?: number
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_broadcasts_campaign_id_fkey"
            columns: ["campaign_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_campaigns"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_campaigns: {
        Row: {
          audience: NonNullable<Json>
          created_at: string
          created_by: string | null
          failed: number
          id: string
          language: string
          media_name: string | null
          name: string
          picture_path: string | null
          rules: NonNullable<Json>
          sent: number
          stage_size: number
          stages: number
          status: string
          template_name: string
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          audience?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language: string
          media_name?: string | null
          name: string
          picture_path?: string | null
          rules?: NonNullable<Json>
          sent?: number
          stage_size?: number
          stages?: number
          status?: string
          template_name: string
          updated_at?: string
        }
        Update: {
          audience?: NonNullable<Json>
          created_at?: string
          created_by?: string | null
          failed?: number
          id?: string
          language?: string
          media_name?: string | null
          name?: string
          picture_path?: string | null
          rules?: NonNullable<Json>
          sent?: number
          stage_size?: number
          stages?: number
          status?: string
          template_name?: string
          updated_at?: string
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
        ComputedFields: never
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
        ComputedFields: never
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
      whatsapp_forward_replies: {
        Row: {
          body: string | null
          created_at: string
          customer_phone: string
          error: string | null
          forward_id: string
          kind: string
          reply_wamid: string
          sent_wamid: string | null
          status: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          created_at?: string
          customer_phone: string
          error?: string | null
          forward_id: string
          kind?: string
          reply_wamid: string
          sent_wamid?: string | null
          status?: string
        }
        Update: {
          body?: string | null
          created_at?: string
          customer_phone?: string
          error?: string | null
          forward_id?: string
          kind?: string
          reply_wamid?: string
          sent_wamid?: string | null
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "whatsapp_forward_replies_forward_id_fkey"
            columns: ["forward_id"]
            isOneToOne: false
            referencedRelation: "whatsapp_forwards"
            referencedColumns: ["id"]
          },
        ]
      }
      whatsapp_forward_settings: {
        Row: {
          alert_sent_at: string | null
          destination_name: string | null
          destination_phone: string | null
          id: boolean
          link_code: string | null
          link_code_expires_at: string | null
          linked_at: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          alert_sent_at?: string | null
          destination_name?: string | null
          destination_phone?: string | null
          id?: boolean
          link_code?: string | null
          link_code_expires_at?: string | null
          linked_at?: string | null
          updated_at?: string
        }
        Update: {
          alert_sent_at?: string | null
          destination_name?: string | null
          destination_phone?: string | null
          id?: boolean
          link_code?: string | null
          link_code_expires_at?: string | null
          linked_at?: string | null
          updated_at?: string
        }
        Relationships: []
      }
      whatsapp_forwards: {
        Row: {
          attempted_at: string | null
          body: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string
          destination_phone: string | null
          error: string | null
          forward_wamid: string | null
          id: string
          kind: string
          received_at: string
          source_wamid: string
          status: string
        }
        ComputedFields: never
        Insert: {
          attempted_at?: string | null
          body?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone: string
          destination_phone?: string | null
          error?: string | null
          forward_wamid?: string | null
          id?: string
          kind?: string
          received_at: string
          source_wamid: string
          status?: string
        }
        Update: {
          attempted_at?: string | null
          body?: string | null
          created_at?: string
          customer_name?: string | null
          customer_phone?: string
          destination_phone?: string | null
          error?: string | null
          forward_wamid?: string | null
          id?: string
          kind?: string
          received_at?: string
          source_wamid?: string
          status?: string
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
          media_name: string | null
          phone_key: string | null
          phone_number_id: string
          picture_path: string | null
          raw: Json | null
          sent_at: string
          source: string
          wamid: string
        }
        ComputedFields: never
        Insert: {
          body?: string | null
          contact_name?: string | null
          contact_phone: string
          direction: string
          id?: string
          kind?: string
          media_name?: string | null
          phone_key?: never
          phone_number_id: string
          picture_path?: string | null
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
          media_name?: string | null
          phone_key?: never
          phone_number_id?: string
          picture_path?: string | null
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
        ComputedFields: never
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
      book_trial: {
        Args: {
          _category?: string
          _kid_age?: number
          _name: string
          _notes?: string
          _phone: string
          _source: string
          _trial_id: string
        }
        Returns: string
      }
      claim_whatsapp_forwards: {
        Args: { p_limit: number }
        Returns: {
          attempted_at: string | null
          body: string | null
          created_at: string
          customer_name: string | null
          customer_phone: string
          destination_phone: string | null
          error: string | null
          forward_wamid: string | null
          id: string
          kind: string
          received_at: string
          source_wamid: string
          status: string
        }[]
        SetofOptions: {
          from: "*"
          to: "whatsapp_forwards"
          isOneToOne: false
          isSetofReturn: true
        }
      }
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
        Args: Record<PropertyKey, never>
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
      invoke_practice_notification_sender: {
        Args: Record<PropertyKey, never>
        Returns: number
      }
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
      mark_app_open: { Args: Record<PropertyKey, never>; Returns: undefined }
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
      website_booking: {
        Args: { p_id: string }
        Returns: {
          amount: number
          day_of_week: number
          duration_min: number
          id: string
          instrument: string
          kind: string
          start_time: string
          starts_at: string
          starts_on: string
          status: string
          student_name: string
          teacher: string
          username: string
        }[]
      }
      website_teachers: {
        Args: Record<PropertyKey, never>
        Returns: {
          instruments: string[]
          name: string
        }[]
      }
      website_timetable: {
        Args: Record<PropertyKey, never>
        Returns: {
          address: string
          audience: string
          batch_id: string
          code: string
          day_of_week: number
          duration_min: number
          fee: number
          fee_cycle: Database["public"]["Enums"]["fee_cycle"]
          instrument: string
          location: string
          max_age: number
          min_age: number
          registration_fee: number
          seats_left: number
          start_time: string
          starts_on: string
          teacher: string
        }[]
      }
      website_trials: {
        Args: Record<PropertyKey, never>
        Returns: {
          audience: string
          duration_min: number
          fee: number
          instrument: string
          max_age: number
          min_age: number
          seats_left: number
          starts_at: string
          trial_id: string
        }[]
      }
      whatsapp_forward_new_code: {
        Args: Record<PropertyKey, never>
        Returns: string
      }
      whatsapp_forward_unlink: {
        Args: Record<PropertyKey, never>
        Returns: undefined
      }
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

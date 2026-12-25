// Plik generowany. Po zmianie migracji wygeneruj go ponownie:
// pnpm exec supabase gen types typescript --local > src/types/database.ts
// (obecna wersja napisana ręcznie w kształcie generatora, bo lokalny Supabase nie działał w sandboxie)

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  public: {
    Tables: {
      activities: {
        Row: {
          difficulty: number | null;
          distance_km: number | null;
          duration_s: number | null;
          kcal: number | null;
          kind: string;
          session_id: string;
          user_id: string;
        };
        Insert: {
          difficulty?: number | null;
          distance_km?: number | null;
          duration_s?: number | null;
          kcal?: number | null;
          kind: string;
          session_id: string;
          user_id: string;
        };
        Update: {
          difficulty?: number | null;
          distance_km?: number | null;
          duration_s?: number | null;
          kcal?: number | null;
          kind?: string;
          session_id?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      activity_kinds: {
        Row: {
          color: string;
          has_distance: boolean;
          id: string;
          name: string;
          user_id: string;
        };
        Insert: {
          color: string;
          has_distance?: boolean;
          id?: string;
          name: string;
          user_id: string;
        };
        Update: {
          color?: string;
          has_distance?: boolean;
          id?: string;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      assistant_changes: {
        Row: {
          after: Json | null;
          applied_at: string | null;
          card: Json;
          conversation_id: string | null;
          created_at: string;
          id: string;
          kind: string;
          message_id: string | null;
          ops: Json;
          state: string;
          state_at: string;
          undo: Json | null;
          user_id: string;
        };
        Insert: {
          after?: Json | null;
          applied_at?: string | null;
          card: Json;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          kind: string;
          message_id?: string | null;
          ops: Json;
          state?: string;
          state_at?: string;
          undo?: Json | null;
          user_id?: string;
        };
        Update: {
          after?: Json | null;
          applied_at?: string | null;
          card?: Json;
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          kind?: string;
          message_id?: string | null;
          ops?: Json;
          state?: string;
          state_at?: string;
          undo?: Json | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_changes_conversation_id_user_id_fkey";
            columns: ["conversation_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "assistant_changes_message_id_user_id_fkey";
            columns: ["message_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_messages";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      assistant_consents: {
        Row: {
          change_modules: string[];
          consent_version: number | null;
          consented_at: string | null;
          created_at: string;
          id: string;
          read_modules: string[];
          user_id: string;
          web_search: boolean;
        };
        Insert: {
          change_modules?: string[];
          consent_version?: number | null;
          consented_at?: string | null;
          created_at?: string;
          id?: string;
          read_modules: string[];
          user_id: string;
          web_search?: boolean;
        };
        Update: {
          change_modules?: string[];
          consent_version?: number | null;
          consented_at?: string | null;
          created_at?: string;
          id?: string;
          read_modules?: string[];
          user_id?: string;
          web_search?: boolean;
        };
        Relationships: [];
      };
      assistant_conversations: {
        Row: {
          created_at: string;
          id: string;
          last_message_at: string;
          opened_at: string;
          sources: string[];
          title: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          last_message_at?: string;
          opened_at?: string;
          sources?: string[];
          title: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          last_message_at?: string;
          opened_at?: string;
          sources?: string[];
          title?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      assistant_habit_reviews: {
        Row: {
          habit_id: string;
          resume_on: string | null;
          reviewed_on: string;
          skip: boolean;
          user_id: string;
        };
        Insert: {
          habit_id: string;
          resume_on?: string | null;
          reviewed_on: string;
          skip?: boolean;
          user_id?: string;
        };
        Update: {
          habit_id?: string;
          resume_on?: string | null;
          reviewed_on?: string;
          skip?: boolean;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_habit_reviews_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_memories: {
        Row: {
          conversation_id: string | null;
          created_at: string;
          id: string;
          message_id: string | null;
          text: string;
          user_id: string;
        };
        Insert: {
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          message_id?: string | null;
          text: string;
          user_id?: string;
        };
        Update: {
          conversation_id?: string | null;
          created_at?: string;
          id?: string;
          message_id?: string | null;
          text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_memories_conversation_id_user_id_fkey";
            columns: ["conversation_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      assistant_messages: {
        Row: {
          conversation_id: string;
          created_at: string;
          deep: boolean;
          details: Json;
          id: string;
          rating: string | null;
          role: string;
          seq: number;
          sources: string[];
          status: string;
          text: string;
          user_id: string;
        };
        Insert: {
          conversation_id: string;
          created_at?: string;
          deep?: boolean;
          details?: Json;
          id?: string;
          rating?: string | null;
          role: string;
          seq?: never;
          sources?: string[];
          status?: string;
          text?: string;
          user_id?: string;
        };
        Update: {
          conversation_id?: string;
          created_at?: string;
          deep?: boolean;
          details?: Json;
          id?: string;
          rating?: string | null;
          role?: string;
          seq?: never;
          sources?: string[];
          status?: string;
          text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_messages_conversation_id_user_id_fkey";
            columns: ["conversation_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      assistant_requests: {
        Row: {
          conversation_id: string | null;
          cost_usd: number | null;
          created_at: string;
          finished_at: string | null;
          id: string;
          input_tokens: number | null;
          kind: string;
          model: string | null;
          output_tokens: number | null;
          plan_dates: string[] | null;
          plan_kind: string | null;
          status: string;
          user_id: string;
        };
        Insert: {
          conversation_id?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          input_tokens?: number | null;
          kind: string;
          model?: string | null;
          output_tokens?: number | null;
          plan_dates?: string[] | null;
          plan_kind?: string | null;
          status?: string;
          user_id: string;
        };
        Update: {
          conversation_id?: string | null;
          cost_usd?: number | null;
          created_at?: string;
          finished_at?: string | null;
          id?: string;
          input_tokens?: number | null;
          kind?: string;
          model?: string | null;
          output_tokens?: number | null;
          plan_dates?: string[] | null;
          plan_kind?: string | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_requests_conversation_id_user_id_fkey";
            columns: ["conversation_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      assistant_returns: {
        Row: {
          answer_message_id: string | null;
          card: Json | null;
          conversation_id: string;
          created_at: string;
          days_shown: number;
          due_on: string | null;
          expires_on: string | null;
          habit_id: string | null;
          id: string;
          kind: string;
          last_shown_on: string | null;
          message_id: string | null;
          needs: string[];
          sources: string[];
          state: string;
          text: string;
          user_id: string;
        };
        Insert: {
          answer_message_id?: string | null;
          card?: Json | null;
          conversation_id: string;
          created_at?: string;
          days_shown?: number;
          due_on?: string | null;
          expires_on?: string | null;
          habit_id?: string | null;
          id?: string;
          kind: string;
          last_shown_on?: string | null;
          message_id?: string | null;
          needs?: string[];
          sources?: string[];
          state?: string;
          text?: string;
          user_id?: string;
        };
        Update: {
          answer_message_id?: string | null;
          card?: Json | null;
          conversation_id?: string;
          created_at?: string;
          days_shown?: number;
          due_on?: string | null;
          expires_on?: string | null;
          habit_id?: string | null;
          id?: string;
          kind?: string;
          last_shown_on?: string | null;
          message_id?: string | null;
          needs?: string[];
          sources?: string[];
          state?: string;
          text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "assistant_returns_conversation_id_user_id_fkey";
            columns: ["conversation_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_conversations";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "assistant_returns_message_id_user_id_fkey";
            columns: ["message_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_messages";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "assistant_returns_answer_message_id_user_id_fkey";
            columns: ["answer_message_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "assistant_messages";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "assistant_returns_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      assistant_settings: {
        Row: {
          change_modules: string[];
          consent_version: number | null;
          consented_at: string | null;
          habit_review_on: boolean;
          last_card_on: string | null;
          memory_on: boolean;
          read_modules: string[];
          returns_on: boolean;
          user_id: string;
          web_search: boolean;
        };
        Insert: {
          change_modules?: string[];
          consent_version?: number | null;
          consented_at?: string | null;
          habit_review_on?: boolean;
          last_card_on?: string | null;
          memory_on?: boolean;
          read_modules?: string[];
          returns_on?: boolean;
          user_id?: string;
          web_search?: boolean;
        };
        Update: {
          change_modules?: string[];
          consent_version?: number | null;
          consented_at?: string | null;
          habit_review_on?: boolean;
          last_card_on?: string | null;
          memory_on?: boolean;
          read_modules?: string[];
          returns_on?: boolean;
          user_id?: string;
          web_search?: boolean;
        };
        Relationships: [];
      };
      auth_attempts: {
        Row: { attempted_at: string; id: number; key: string };
        Insert: { attempted_at?: string; id?: never; key: string };
        Update: { attempted_at?: string; id?: never; key?: string };
        Relationships: [];
      };
      block_exceptions: {
        Row: {
          block_id: string;
          kind: string;
          new_duration_min: number | null;
          new_start_local: string | null;
          new_title: string | null;
          occurrence_date: string;
          trip_id: string | null;
          user_id: string;
        };
        Insert: {
          block_id: string;
          kind: string;
          new_duration_min?: number | null;
          new_start_local?: string | null;
          new_title?: string | null;
          occurrence_date: string;
          trip_id?: string | null;
          user_id: string;
        };
        Update: {
          block_id?: string;
          kind?: string;
          new_duration_min?: number | null;
          new_start_local?: string | null;
          new_title?: string | null;
          occurrence_date?: string;
          trip_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "block_exceptions_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "block_exceptions_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      block_statuses: {
        Row: {
          block_id: string;
          decided_at: string | null;
          moved_at: string | null;
          moves: number;
          occurrence_date: string;
          reason: string | null;
          status: string | null;
          user_id: string;
        };
        Insert: {
          block_id: string;
          decided_at?: string | null;
          moved_at?: string | null;
          moves?: number;
          occurrence_date: string;
          reason?: string | null;
          status?: string | null;
          user_id: string;
        };
        Update: {
          block_id?: string;
          decided_at?: string | null;
          moved_at?: string | null;
          moves?: number;
          occurrence_date?: string;
          reason?: string | null;
          status?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "block_statuses_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
        ];
      };
      blocks: {
        Row: {
          category_id: string | null;
          created_at: string | null;
          duration_min: number;
          id: string;
          note: string | null;
          recurrence: Json | null;
          remind: boolean;
          start_local: string;
          timezone: string;
          title: string;
          updated_at: string | null;
          user_id: string;
        };
        Insert: {
          category_id?: string | null;
          created_at?: string | null;
          duration_min: number;
          id?: string;
          note?: string | null;
          recurrence?: Json | null;
          remind?: boolean;
          start_local: string;
          timezone: string;
          title: string;
          updated_at?: string | null;
          user_id: string;
        };
        Update: {
          category_id?: string | null;
          created_at?: string | null;
          duration_min?: number;
          id?: string;
          note?: string | null;
          recurrence?: Json | null;
          remind?: boolean;
          start_local?: string;
          timezone?: string;
          title?: string;
          updated_at?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "blocks_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      categories: {
        Row: {
          color: string;
          created_at: string | null;
          hidden: boolean;
          id: string;
          is_system: boolean;
          name: string;
          position: number;
          user_id: string;
        };
        Insert: {
          color: string;
          created_at?: string | null;
          hidden?: boolean;
          id?: string;
          is_system?: boolean;
          name: string;
          position: number;
          user_id: string;
        };
        Update: {
          color?: string;
          created_at?: string | null;
          hidden?: boolean;
          id?: string;
          is_system?: boolean;
          name?: string;
          position?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      exercises: {
        Row: {
          hidden: boolean;
          equipment: string | null;
          kind: string | null;
          note: string | null;
          rest_s: number | null;
          bodyweight: boolean;
          created_at: string | null;
          id: string;
          muscle_group: string | null;
          name: string;
          user_id: string;
        };
        Insert: {
          hidden?: boolean;
          equipment?: string | null;
          kind?: string | null;
          note?: string | null;
          rest_s?: number | null;
          bodyweight?: boolean;
          created_at?: string | null;
          id?: string;
          muscle_group?: string | null;
          name: string;
          user_id: string;
        };
        Update: {
          hidden?: boolean;
          equipment?: string | null;
          kind?: string | null;
          note?: string | null;
          rest_s?: number | null;
          bodyweight?: boolean;
          created_at?: string | null;
          id?: string;
          muscle_group?: string | null;
          name?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      food_entries: {
        Row: {
          created_at: string;
          date: string;
          eaten_at: string | null;
          id: string;
          meal: string;
          measure_qty: number | null;
          position: number;
          product_id: string | null;
          qty: number;
          recipe_id: string | null;
          snap_carbs: number | null;
          snap_fat: number | null;
          snap_kcal: number | null;
          snap_name: string | null;
          snap_protein: number | null;
          status: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          date: string;
          eaten_at?: string | null;
          id?: string;
          meal: string;
          measure_qty?: number | null;
          position?: number;
          product_id?: string | null;
          qty: number;
          recipe_id?: string | null;
          snap_carbs?: number | null;
          snap_fat?: number | null;
          snap_kcal?: number | null;
          snap_name?: string | null;
          snap_protein?: number | null;
          status?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          date?: string;
          eaten_at?: string | null;
          id?: string;
          meal?: string;
          measure_qty?: number | null;
          position?: number;
          product_id?: string | null;
          qty?: number;
          recipe_id?: string | null;
          snap_carbs?: number | null;
          snap_fat?: number | null;
          snap_kcal?: number | null;
          snap_name?: string | null;
          snap_protein?: number | null;
          status?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "food_entries_recipe_id_user_id_fkey";
            columns: ["recipe_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "food_recipes";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "food_entries_product_id_user_id_fkey";
            columns: ["product_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "food_products";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      food_goals: {
        Row: {
          base_kcal: number;
          fat_g: number | null;
          goal: string;
          own: boolean;
          protein_g: number | null;
          user_id: string;
          valid_from: string;
        };
        Insert: {
          base_kcal?: number;
          fat_g?: number | null;
          goal?: string;
          own?: boolean;
          protein_g?: number | null;
          user_id?: string;
          valid_from: string;
        };
        Update: {
          base_kcal?: number;
          fat_g?: number | null;
          goal?: string;
          own?: boolean;
          protein_g?: number | null;
          user_id?: string;
          valid_from?: string;
        };
        Relationships: [];
      };
      food_products: {
        Row: {
          aisle: string;
          carbs: number;
          created_at: string;
          deleted_at: string | null;
          fat: number;
          id: string;
          kcal: number;
          library_key: string | null;
          measure: string | null;
          measure_weight: number | null;
          name: string;
          protein: number;
          unit: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          aisle?: string;
          carbs: number;
          created_at?: string;
          deleted_at?: string | null;
          fat: number;
          id?: string;
          kcal: number;
          library_key?: string | null;
          measure?: string | null;
          measure_weight?: number | null;
          name: string;
          protein: number;
          unit?: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          aisle?: string;
          carbs?: number;
          created_at?: string;
          deleted_at?: string | null;
          fat?: number;
          id?: string;
          kcal?: number;
          library_key?: string | null;
          measure?: string | null;
          measure_weight?: number | null;
          name?: string;
          protein?: number;
          unit?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      food_recipe_items: {
        Row: {
          id: string;
          in_measure: boolean;
          position: number;
          product_id: string;
          qty: number;
          recipe_id: string;
          user_id: string;
        };
        Insert: {
          id?: string;
          in_measure?: boolean;
          position: number;
          product_id: string;
          qty: number;
          recipe_id: string;
          user_id?: string;
        };
        Update: {
          id?: string;
          in_measure?: boolean;
          position?: number;
          product_id?: string;
          qty?: number;
          recipe_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "food_recipe_items_recipe_id_user_id_fkey";
            columns: ["recipe_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "food_recipes";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "food_recipe_items_product_id_user_id_fkey";
            columns: ["product_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "food_products";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      food_recipes: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          favorite: boolean;
          id: string;
          meal: string;
          name: string;
          servings: number;
          steps: string[];
          time_min: number;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          favorite?: boolean;
          id?: string;
          meal: string;
          name: string;
          servings?: number;
          steps?: string[];
          time_min: number;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          favorite?: boolean;
          id?: string;
          meal?: string;
          name?: string;
          servings?: number;
          steps?: string[];
          time_min?: number;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      food_shopping: {
        Row: {
          at_home: boolean;
          bought_at: string | null;
          bought_qty: number;
          product_id: string;
          user_id: string;
        };
        Insert: {
          at_home?: boolean;
          bought_at?: string | null;
          bought_qty?: number;
          product_id: string;
          user_id?: string;
        };
        Update: {
          at_home?: boolean;
          bought_at?: string | null;
          bought_qty?: number;
          product_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "food_shopping_product_id_user_id_fkey";
            columns: ["product_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "food_products";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      gym_sets: {
        Row: {
          distance_km: number | null;
          duration_s: number | null;
          set_type: string;
          done: boolean;
          exercise_id: string;
          exercise_position: number;
          id: string;
          reps: number | null;
          session_id: string;
          set_no: number;
          user_id: string;
          weight_kg: number | null;
        };
        Insert: {
          distance_km?: number | null;
          duration_s?: number | null;
          set_type?: string;
          done?: boolean;
          exercise_id: string;
          exercise_position: number;
          id?: string;
          reps?: number | null;
          session_id: string;
          set_no: number;
          user_id: string;
          weight_kg?: number | null;
        };
        Update: {
          distance_km?: number | null;
          duration_s?: number | null;
          set_type?: string;
          done?: boolean;
          exercise_id?: string;
          exercise_position?: number;
          id?: string;
          reps?: number | null;
          session_id?: string;
          set_no?: number;
          user_id?: string;
          weight_kg?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "gym_sets_exercise_id_fkey";
            columns: ["exercise_id"];
            isOneToOne: false;
            referencedRelation: "exercises";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "gym_sets_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: false;
            referencedRelation: "sport_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      feedback: {
        Row: {
          context: Json;
          contact: boolean;
          created_at: string;
          id: string;
          kind: string;
          message: string;
          user_id: string;
        };
        Insert: {
          context?: Json;
          contact?: boolean;
          created_at?: string;
          id?: string;
          kind: string;
          message: string;
          user_id?: string;
        };
        Update: {
          context?: Json;
          contact?: boolean;
          created_at?: string;
          id?: string;
          kind?: string;
          message?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      habit_blocks: {
        Row: {
          block_id: string;
          habit_id: string;
          user_id: string;
          valid_from: string;
          valid_to: string | null;
        };
        Insert: {
          block_id: string;
          habit_id: string;
          user_id: string;
          valid_from: string;
          valid_to?: string | null;
        };
        Update: {
          block_id?: string;
          habit_id?: string;
          user_id?: string;
          valid_from?: string;
          valid_to?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "habit_blocks_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "habit_blocks_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      habit_checks: {
        Row: {
          date: string;
          habit_id: string;
          minutes: number | null;
          user_id: string;
        };
        Insert: {
          date: string;
          habit_id: string;
          minutes?: number | null;
          user_id: string;
        };
        Update: {
          date?: string;
          habit_id?: string;
          minutes?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "habit_checks_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      habit_notes: {
        Row: {
          created_at: string | null;
          date: string;
          habit_id: string;
          id: string;
          text: string;
          user_id: string;
        };
        Insert: {
          created_at?: string | null;
          date: string;
          habit_id: string;
          id?: string;
          text: string;
          user_id: string;
        };
        Update: {
          created_at?: string | null;
          date?: string;
          habit_id?: string;
          id?: string;
          text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "habit_notes_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      habit_progress: {
        Row: {
          date: string;
          habit_id: string;
          qty: number;
          user_id: string;
        };
        Insert: {
          date: string;
          habit_id: string;
          qty: number;
          user_id: string;
        };
        Update: {
          date?: string;
          habit_id?: string;
          qty?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "habit_progress_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      habit_schedules: {
        Row: {
          habit_id: string;
          schedule_type: string;
          times_per_week: number | null;
          user_id: string;
          valid_from: string;
          weekdays: number[];
        };
        Insert: {
          habit_id: string;
          schedule_type: string;
          times_per_week?: number | null;
          user_id: string;
          valid_from: string;
          weekdays?: number[];
        };
        Update: {
          habit_id?: string;
          schedule_type?: string;
          times_per_week?: number | null;
          user_id?: string;
          valid_from?: string;
          weekdays?: number[];
        };
        Relationships: [
          {
            foreignKeyName: "habit_schedules_habit_id_fkey";
            columns: ["habit_id"];
            isOneToOne: false;
            referencedRelation: "habits";
            referencedColumns: ["id"];
          },
        ];
      };
      habits: {
        Row: {
          color: string;
          counts_reading: boolean;
          created_at: string | null;
          goal_qty: number | null;
          goal_unit: string | null;
          icon: string;
          id: string;
          name: string;
          pinned: boolean;
          remind_at: string | null;
          show_on_today: boolean;
          user_id: string;
        };
        Insert: {
          color?: string;
          counts_reading?: boolean;
          created_at?: string | null;
          goal_qty?: number | null;
          goal_unit?: string | null;
          icon?: string;
          id?: string;
          name: string;
          pinned?: boolean;
          remind_at?: string | null;
          show_on_today?: boolean;
          user_id: string;
        };
        Update: {
          color?: string;
          counts_reading?: boolean;
          created_at?: string | null;
          goal_qty?: number | null;
          goal_unit?: string | null;
          icon?: string;
          id?: string;
          name?: string;
          pinned?: boolean;
          remind_at?: string | null;
          show_on_today?: boolean;
          user_id?: string;
        };
        Relationships: [];
      };
      learn_books: {
        Row: {
          author: string;
          created_at: string;
          deleted_at: string | null;
          finished_on: string | null;
          genre_id: string | null;
          id: string;
          note: string;
          page: number;
          pages: number | null;
          progress_pct: number | null;
          rating: number;
          source_row_id: string | null;
          status: string;
          title: string;
          user_id: string;
        };
        Insert: {
          author?: string;
          created_at?: string;
          deleted_at?: string | null;
          finished_on?: string | null;
          genre_id?: string | null;
          id?: string;
          note?: string;
          page?: number;
          pages?: number | null;
          progress_pct?: number | null;
          rating?: number;
          source_row_id?: string | null;
          status: string;
          title: string;
          user_id?: string;
        };
        Update: {
          author?: string;
          created_at?: string;
          deleted_at?: string | null;
          finished_on?: string | null;
          genre_id?: string | null;
          id?: string;
          note?: string;
          page?: number;
          pages?: number | null;
          progress_pct?: number | null;
          rating?: number;
          source_row_id?: string | null;
          status?: string;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "learn_books_genre_id_user_id_fkey";
            columns: ["genre_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "learn_genres";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      learn_course_blocks: {
        Row: {
          block_id: string;
          course_id: string;
          user_id: string;
        };
        Insert: {
          block_id: string;
          course_id: string;
          user_id?: string;
        };
        Update: {
          block_id?: string;
          course_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "learn_course_blocks_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: true;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "learn_course_blocks_course_id_user_id_fkey";
            columns: ["course_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "learn_courses";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      learn_courses: {
        Row: {
          block_plan: Json | null;
          created_at: string;
          deleted_at: string | null;
          done: number;
          due: string | null;
          finished_on: string | null;
          id: string;
          lesson_min: number;
          lessons: string[];
          platform: string;
          status: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          block_plan?: Json | null;
          created_at?: string;
          deleted_at?: string | null;
          done?: number;
          due?: string | null;
          finished_on?: string | null;
          id?: string;
          lesson_min?: number;
          lessons: string[];
          platform: string;
          status: string;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          block_plan?: Json | null;
          created_at?: string;
          deleted_at?: string | null;
          done?: number;
          due?: string | null;
          finished_on?: string | null;
          id?: string;
          lesson_min?: number;
          lessons?: string[];
          platform?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      learn_genres: {
        Row: {
          color: string;
          deleted_at: string | null;
          id: string;
          name: string;
          position: number;
          user_id: string;
        };
        Insert: {
          color: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          position?: number;
          user_id?: string;
        };
        Update: {
          color?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          position?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      learn_lesson_log: {
        Row: {
          course_id: string | null;
          date: string;
          id: string;
          lesson_no: number | null;
          minutes: number;
          user_id: string;
        };
        Insert: {
          course_id?: string | null;
          date: string;
          id?: string;
          lesson_no?: number | null;
          minutes: number;
          user_id?: string;
        };
        Update: {
          course_id?: string | null;
          date?: string;
          id?: string;
          lesson_no?: number | null;
          minutes?: number;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "learn_lesson_log_course_id_user_id_fkey";
            columns: ["course_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "learn_courses";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      learn_settings: {
        Row: {
          book_goal: number;
          category_id: string | null;
          user_id: string;
        };
        Insert: {
          book_goal?: number;
          category_id?: string | null;
          user_id?: string;
        };
        Update: {
          book_goal?: number;
          category_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "learn_settings_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      learn_terms: {
        Row: {
          course_id: string;
          date: string;
          deleted_at: string | null;
          done_at: string | null;
          id: string;
          name: string;
          start_min: number | null;
          user_id: string;
        };
        Insert: {
          course_id: string;
          date: string;
          deleted_at?: string | null;
          done_at?: string | null;
          id?: string;
          name: string;
          start_min?: number | null;
          user_id?: string;
        };
        Update: {
          course_id?: string;
          date?: string;
          deleted_at?: string | null;
          done_at?: string | null;
          id?: string;
          name?: string;
          start_min?: number | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "learn_terms_course_id_user_id_fkey";
            columns: ["course_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "learn_courses";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      money_accounts: {
        Row: {
          archived_at: string | null;
          bank: string;
          created_at: string;
          deleted_at: string | null;
          id: string;
          kind: string;
          name: string;
          position: number;
          start_amount: number | null;
          start_date: string | null;
          start_set_at: string | null;
          user_id: string;
        };
        Insert: {
          archived_at?: string | null;
          bank?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          kind: string;
          name: string;
          position?: number;
          start_amount?: number | null;
          start_date?: string | null;
          start_set_at?: string | null;
          user_id?: string;
        };
        Update: {
          archived_at?: string | null;
          bank?: string;
          created_at?: string;
          deleted_at?: string | null;
          id?: string;
          kind?: string;
          name?: string;
          position?: number;
          start_amount?: number | null;
          start_date?: string | null;
          start_set_at?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      money_categories: {
        Row: {
          color: string;
          deleted_at: string | null;
          id: string;
          name: string;
          position: number;
          system_key: string | null;
          user_id: string;
        };
        Insert: {
          color: string;
          deleted_at?: string | null;
          id?: string;
          name: string;
          position?: number;
          system_key?: string | null;
          user_id?: string;
        };
        Update: {
          color?: string;
          deleted_at?: string | null;
          id?: string;
          name?: string;
          position?: number;
          system_key?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      money_limits: {
        Row: {
          amount: number | null;
          category_id: string;
          month: string;
          user_id: string;
        };
        Insert: {
          amount?: number | null;
          category_id: string;
          month: string;
          user_id?: string;
        };
        Update: {
          amount?: number | null;
          category_id?: string;
          month?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "money_limits_category_id_user_id_fkey";
            columns: ["category_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_categories";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      money_settings: {
        Row: {
          default_account_id: string | null;
          renewals_from: string;
          user_id: string;
        };
        Insert: {
          default_account_id?: string | null;
          renewals_from: string;
          user_id: string;
        };
        Update: {
          default_account_id?: string | null;
          renewals_from?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "money_settings_default_account_id_user_id_fkey";
            columns: ["default_account_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_accounts";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      money_subscriptions: {
        Row: {
          account_id: string | null;
          row_id: string;
          user_id: string;
        };
        Insert: {
          account_id?: string | null;
          row_id: string;
          user_id?: string;
        };
        Update: {
          account_id?: string | null;
          row_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "money_subscriptions_account_id_user_id_fkey";
            columns: ["account_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_accounts";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "money_subscriptions_row_id_fkey";
            columns: ["row_id"];
            isOneToOne: true;
            referencedRelation: "page_rows";
            referencedColumns: ["id"];
          },
        ];
      };
      money_transactions: {
        Row: {
          account_id: string;
          amount: number;
          booking_id: string | null;
          category_id: string | null;
          created_at: string;
          date: string;
          deleted_at: string | null;
          description: string;
          id: string;
          import_id: string | null;
          import_key: string | null;
          income_other: boolean;
          kind: string;
          outside: boolean;
          renewal_date: string | null;
          subscription_row_id: string | null;
          to_account_id: string | null;
          trip_id: string | null;
          user_id: string;
        };
        Insert: {
          account_id: string;
          amount: number;
          booking_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          date: string;
          deleted_at?: string | null;
          description?: string;
          id?: string;
          import_id?: string | null;
          import_key?: string | null;
          income_other?: boolean;
          kind: string;
          outside?: boolean;
          renewal_date?: string | null;
          subscription_row_id?: string | null;
          to_account_id?: string | null;
          trip_id?: string | null;
          user_id?: string;
        };
        Update: {
          account_id?: string;
          amount?: number;
          booking_id?: string | null;
          category_id?: string | null;
          created_at?: string;
          date?: string;
          deleted_at?: string | null;
          description?: string;
          id?: string;
          import_id?: string | null;
          import_key?: string | null;
          income_other?: boolean;
          kind?: string;
          outside?: boolean;
          renewal_date?: string | null;
          subscription_row_id?: string | null;
          to_account_id?: string | null;
          trip_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "money_transactions_account_id_user_id_fkey";
            columns: ["account_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_accounts";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "money_transactions_booking_id_user_id_fkey";
            columns: ["booking_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trip_bookings";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "money_transactions_category_id_user_id_fkey";
            columns: ["category_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_categories";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "money_transactions_subscription_row_id_fkey";
            columns: ["subscription_row_id"];
            isOneToOne: false;
            referencedRelation: "page_rows";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "money_transactions_to_account_id_user_id_fkey";
            columns: ["to_account_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "money_accounts";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "money_transactions_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      notifications: {
        Row: {
          body: string;
          created_at: string;
          for_date: string;
          id: string;
          kind: string;
          read_at: string | null;
          ref: string;
          title: string;
          url: string;
          user_id: string;
        };
        Insert: {
          read_at?: string | null;
        };
        Update: {
          read_at?: string | null;
        };
        Relationships: [];
      };
      notification_settings: {
        Row: {
          before_block_min: number | null;
          created_at: string | null;
          habits_enabled: boolean;
          last_test_push_at: string | null;
          push_enabled: boolean;
          quiet_enabled: boolean;
          quiet_from: string;
          quiet_to: string;
          records_enabled: boolean;
          renewal_days_before: number;
          renewal_hour: number;
          renewals_enabled: boolean;
          renewed_enabled: boolean;
          sport_enabled: boolean;
          streaks_enabled: boolean;
          today_enabled: boolean;
          summary_enabled: boolean;
          ask_enabled: boolean;
          week_enabled: boolean;
          limit_enabled: boolean;
          risk_enabled: boolean;
          meal_enabled: boolean;
          flight_enabled: boolean;
          checkin_enabled: boolean;
          payment_enabled: boolean;
          bedtime_enabled: boolean;
          user_id: string;
          weekly_summary: boolean;
          weekly_summary_at: string;
        };
        Insert: {
          before_block_min?: number | null;
          created_at?: string | null;
          habits_enabled?: boolean;
          last_test_push_at?: string | null;
          push_enabled?: boolean;
          quiet_enabled?: boolean;
          quiet_from?: string;
          quiet_to?: string;
          records_enabled?: boolean;
          renewal_days_before?: number;
          renewal_hour?: number;
          renewals_enabled?: boolean;
          renewed_enabled?: boolean;
          sport_enabled?: boolean;
          streaks_enabled?: boolean;
          today_enabled?: boolean;
          summary_enabled?: boolean;
          ask_enabled?: boolean;
          week_enabled?: boolean;
          limit_enabled?: boolean;
          risk_enabled?: boolean;
          meal_enabled?: boolean;
          flight_enabled?: boolean;
          checkin_enabled?: boolean;
          payment_enabled?: boolean;
          bedtime_enabled?: boolean;
          user_id: string;
          weekly_summary?: boolean;
          weekly_summary_at?: string;
        };
        Update: {
          before_block_min?: number | null;
          created_at?: string | null;
          habits_enabled?: boolean;
          last_test_push_at?: string | null;
          push_enabled?: boolean;
          quiet_enabled?: boolean;
          quiet_from?: string;
          quiet_to?: string;
          records_enabled?: boolean;
          renewal_days_before?: number;
          renewal_hour?: number;
          renewals_enabled?: boolean;
          renewed_enabled?: boolean;
          sport_enabled?: boolean;
          streaks_enabled?: boolean;
          today_enabled?: boolean;
          summary_enabled?: boolean;
          ask_enabled?: boolean;
          week_enabled?: boolean;
          limit_enabled?: boolean;
          risk_enabled?: boolean;
          meal_enabled?: boolean;
          flight_enabled?: boolean;
          checkin_enabled?: boolean;
          payment_enabled?: boolean;
          bedtime_enabled?: boolean;
          user_id?: string;
          weekly_summary?: boolean;
          weekly_summary_at?: string;
        };
        Relationships: [];
      };
      page_blocks: {
        Row: {
          content: Json;
          created_at: string | null;
          deleted_at: string | null;
          id: string;
          page_id: string;
          position: number;
          row_id: string | null;
          type: string;
          user_id: string;
        };
        Insert: {
          content?: Json;
          created_at?: string | null;
          deleted_at?: string | null;
          id?: string;
          page_id: string;
          position?: number;
          row_id?: string | null;
          type: string;
          user_id?: string;
        };
        Update: {
          content?: Json;
          created_at?: string | null;
          deleted_at?: string | null;
          id?: string;
          page_id?: string;
          position?: number;
          row_id?: string | null;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "page_blocks_page_id_fkey";
            columns: ["page_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id"];
          },
        ];
      };
      page_fields: {
        Row: {
          block_id: string;
          config: Json;
          id: string;
          is_title: boolean;
          name: string;
          position: number;
          type: string;
          user_id: string;
        };
        Insert: {
          block_id: string;
          config?: Json;
          id?: string;
          is_title?: boolean;
          name: string;
          position?: number;
          type: string;
          user_id?: string;
        };
        Update: {
          block_id?: string;
          config?: Json;
          id?: string;
          is_title?: boolean;
          name?: string;
          position?: number;
          type?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "page_fields_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "page_blocks";
            referencedColumns: ["id"];
          },
        ];
      };
      page_images_unused: {
        Row: {
          path: string;
          since: string;
        };
        Insert: {
          path: string;
          since?: string;
        };
        Update: {
          path?: string;
          since?: string;
        };
        Relationships: [];
      };
      page_rows: {
        Row: {
          block_id: string;
          body: Json;
          body_version: number;
          created_at: string | null;
          deleted_at: string | null;
          icon: string;
          id: string;
          parent_id: string | null;
          position: number;
          remind: boolean;
          updated_at: string | null;
          user_id: string;
          values: Json;
        };
        Insert: {
          block_id: string;
          body?: Json;
          body_version?: number;
          created_at?: string | null;
          deleted_at?: string | null;
          icon?: string;
          id?: string;
          parent_id?: string | null;
          position?: number;
          remind?: boolean;
          updated_at?: string | null;
          user_id?: string;
          values?: Json;
        };
        Update: {
          block_id?: string;
          body?: Json;
          body_version?: number;
          created_at?: string | null;
          deleted_at?: string | null;
          icon?: string;
          id?: string;
          parent_id?: string | null;
          position?: number;
          remind?: boolean;
          updated_at?: string | null;
          user_id?: string;
          values?: Json;
        };
        Relationships: [
          {
            foreignKeyName: "page_rows_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "page_blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "page_rows_parent_fkey";
            columns: ["parent_id", "block_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "page_rows";
            referencedColumns: ["id", "block_id", "user_id"];
          },
        ];
      };
      pages: {
        Row: {
          body: Json | null;
          body_version: number;
          color: string;
          cover: number | null;
          created_at: string | null;
          deleted_at: string | null;
          description: string;
          favorite: boolean;
          hidden: boolean;
          icon: string;
          id: string;
          is_system: boolean;
          narrow: boolean;
          parent_id: string | null;
          position: number;
          row_id: string | null;
          template_key: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          body?: Json | null;
          body_version?: number;
          color?: string;
          cover?: number | null;
          created_at?: string | null;
          deleted_at?: string | null;
          description?: string;
          favorite?: boolean;
          hidden?: boolean;
          icon?: string;
          id?: string;
          is_system?: boolean;
          narrow?: boolean;
          parent_id?: string | null;
          position?: number;
          row_id?: string | null;
          template_key?: string | null;
          title?: string;
          user_id?: string;
        };
        Update: {
          body?: Json | null;
          body_version?: number;
          color?: string;
          cover?: number | null;
          created_at?: string | null;
          deleted_at?: string | null;
          description?: string;
          favorite?: boolean;
          hidden?: boolean;
          icon?: string;
          id?: string;
          is_system?: boolean;
          narrow?: boolean;
          parent_id?: string | null;
          position?: number;
          row_id?: string | null;
          template_key?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pages_parent_fkey";
            columns: ["parent_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "pages";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      password_check_failures: {
        Row: {
          failed_at: string;
          user_id: string;
        };
        Insert: {
          failed_at?: string;
          user_id: string;
        };
        Update: {
          failed_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      health_consents: {
        Row: { id: string; user_id: string; created_at: string; granted: boolean; consent_version: number };
        Insert: { id?: string; user_id: string; created_at?: string; granted: boolean; consent_version: number };
        Update: { id?: string; user_id?: string; created_at?: string; granted?: boolean; consent_version?: number };
        Relationships: [];
      };
      profiles: {
        Row: {
          age_confirmed_at: string | null;
          health_consent: boolean | null;
          health_consent_at: string | null;
          health_consent_version: number | null;
          health_hold: Json | null;
          address_form: string;
          assistant_enabled: boolean;
          avatar_path: string | null;
          block_status_since: string;
          calendar_block_min: number;
          calendar_from_hour: number;
          calendar_show_pages: boolean;
          calendar_show_renewals: boolean;
          calendar_show_sport: boolean;
          calendar_to_hour: number;
          calendar_view: string;
          calendar_week_numbers: boolean;
          auto_routines: boolean;
          confirm_ask: boolean;
          evening_summary: boolean;
          evening_summary_min: number;
          clock: string | null;
          created_at: string | null;
          currency: string | null;
          deletion_requested_at: string | null;
          first_steps: Json;
          first_steps_hidden: boolean;
          tracked_sports: Json;
          display_name: string | null;
          goals: string[] | null;
          module_order: string[];
          modules: string[];
          height_cm: number | null;
          learn_goal_hours: number;
          onboarded_at: string | null;
          onboarding_step: number;
          pending_pages: string[] | null;
          plan: string;
          referral_other: string | null;
          referral_source: string | null;
          roles: string[] | null;
          sleep_goal_min: number | null;
          study_field: string | null;
          sleep_bedtime: string;
          vault_ask_on_reveal: boolean;
          vault_clear_clipboard: boolean;
          vault_lock_min: number;
          timezone: string | null;
          today_show_renewals: boolean;
          user_id: string;
          week_start: string | null;
          km_goal_on: boolean;
          workouts_goal_on: boolean;
          weekly_km_goal: number | null;
          weekly_workouts_goal: number | null;
          weight_kg: number | null;
        };
        Insert: {
          age_confirmed_at?: string | null;
          health_consent?: boolean | null;
          health_consent_at?: string | null;
          health_consent_version?: number | null;
          health_hold?: Json | null;
          address_form?: string;
          assistant_enabled?: boolean;
          avatar_path?: string | null;
          block_status_since?: string;
          calendar_block_min?: number;
          calendar_from_hour?: number;
          calendar_show_pages?: boolean;
          calendar_show_renewals?: boolean;
          calendar_show_sport?: boolean;
          calendar_to_hour?: number;
          calendar_view?: string;
          calendar_week_numbers?: boolean;
          auto_routines?: boolean;
          confirm_ask?: boolean;
          evening_summary?: boolean;
          evening_summary_min?: number;
          clock?: string | null;
          created_at?: string | null;
          currency?: string | null;
          deletion_requested_at?: string | null;
          first_steps?: Json;
          first_steps_hidden?: boolean;
          tracked_sports?: Json;
          display_name?: string | null;
          goals?: string[] | null;
          module_order?: string[];
          modules?: string[];
          height_cm?: number | null;
          learn_goal_hours?: number;
          onboarded_at?: string | null;
          onboarding_step?: number;
          pending_pages?: string[] | null;
          plan?: string;
          referral_other?: string | null;
          referral_source?: string | null;
          roles?: string[] | null;
          sleep_goal_min?: number | null;
          study_field?: string | null;
          sleep_bedtime?: string;
          vault_ask_on_reveal?: boolean;
          vault_clear_clipboard?: boolean;
          vault_lock_min?: number;
          timezone?: string | null;
          today_show_renewals?: boolean;
          user_id: string;
          week_start?: string | null;
          km_goal_on?: boolean;
          workouts_goal_on?: boolean;
          weekly_km_goal?: number | null;
          weekly_workouts_goal?: number | null;
          weight_kg?: number | null;
        };
        Update: {
          age_confirmed_at?: string | null;
          health_consent?: boolean | null;
          health_consent_at?: string | null;
          health_consent_version?: number | null;
          health_hold?: Json | null;
          address_form?: string;
          assistant_enabled?: boolean;
          avatar_path?: string | null;
          block_status_since?: string;
          calendar_block_min?: number;
          calendar_from_hour?: number;
          calendar_show_pages?: boolean;
          calendar_show_renewals?: boolean;
          calendar_show_sport?: boolean;
          calendar_to_hour?: number;
          calendar_view?: string;
          calendar_week_numbers?: boolean;
          auto_routines?: boolean;
          confirm_ask?: boolean;
          evening_summary?: boolean;
          evening_summary_min?: number;
          clock?: string | null;
          created_at?: string | null;
          currency?: string | null;
          deletion_requested_at?: string | null;
          first_steps?: Json;
          first_steps_hidden?: boolean;
          tracked_sports?: Json;
          display_name?: string | null;
          goals?: string[] | null;
          module_order?: string[];
          modules?: string[];
          height_cm?: number | null;
          learn_goal_hours?: number;
          onboarded_at?: string | null;
          onboarding_step?: number;
          pending_pages?: string[] | null;
          plan?: string;
          referral_other?: string | null;
          referral_source?: string | null;
          roles?: string[] | null;
          sleep_goal_min?: number | null;
          study_field?: string | null;
          sleep_bedtime?: string;
          vault_ask_on_reveal?: boolean;
          vault_clear_clipboard?: boolean;
          vault_lock_min?: number;
          timezone?: string | null;
          today_show_renewals?: boolean;
          user_id?: string;
          week_start?: string | null;
          km_goal_on?: boolean;
          workouts_goal_on?: boolean;
          weekly_km_goal?: number | null;
          weekly_workouts_goal?: number | null;
          weight_kg?: number | null;
        };
        Relationships: [];
      };
      project_areas: {
        Row: {
          id: string;
          name: string;
          position: number;
          user_id: string;
        };
        Insert: {
          id?: string;
          name: string;
          position?: number;
          user_id?: string;
        };
        Update: {
          id?: string;
          name?: string;
          position?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      project_blocks: {
        Row: {
          block_id: string;
          origin: string;
          project_id: string;
          user_id: string;
        };
        Insert: {
          block_id: string;
          origin: string;
          project_id: string;
          user_id?: string;
        };
        Update: {
          block_id?: string;
          origin?: string;
          project_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_blocks_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: true;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "project_blocks_project_id_user_id_fkey";
            columns: ["project_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      project_log: {
        Row: {
          created_at: string;
          day: string;
          id: string;
          project_id: string;
          text: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          day: string;
          id?: string;
          project_id: string;
          text: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          id?: string;
          project_id?: string;
          text?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_log_project_id_user_id_fkey";
            columns: ["project_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      project_milestones: {
        Row: {
          end_on: string | null;
          id: string;
          name: string;
          position: number;
          project_id: string;
          start_on: string | null;
          user_id: string;
        };
        Insert: {
          end_on?: string | null;
          id?: string;
          name: string;
          position?: number;
          project_id: string;
          start_on?: string | null;
          user_id?: string;
        };
        Update: {
          end_on?: string | null;
          id?: string;
          name?: string;
          position?: number;
          project_id?: string;
          start_on?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_milestones_project_id_user_id_fkey";
            columns: ["project_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      project_settings: {
        Row: {
          category_id: string | null;
          user_id: string;
        };
        Insert: {
          category_id?: string | null;
          user_id?: string;
        };
        Update: {
          category_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_settings_category_id_fkey";
            columns: ["category_id"];
            isOneToOne: false;
            referencedRelation: "categories";
            referencedColumns: ["id"];
          },
        ];
      };
      project_tasks: {
        Row: {
          created_at: string;
          deleted_at: string | null;
          done_on: string | null;
          due_on: string | null;
          id: string;
          milestone_id: string | null;
          note: string;
          priority: string;
          project_id: string;
          status: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          deleted_at?: string | null;
          done_on?: string | null;
          due_on?: string | null;
          id?: string;
          milestone_id?: string | null;
          note?: string;
          priority?: string;
          project_id: string;
          status?: string;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          created_at?: string;
          deleted_at?: string | null;
          done_on?: string | null;
          due_on?: string | null;
          id?: string;
          milestone_id?: string | null;
          note?: string;
          priority?: string;
          project_id?: string;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "project_tasks_milestone_id_user_id_fkey";
            columns: ["milestone_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "project_milestones";
            referencedColumns: ["id", "user_id"];
          },
          {
            foreignKeyName: "project_tasks_project_id_user_id_fkey";
            columns: ["project_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "projects";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      projects: {
        Row: {
          area_id: string;
          block_plan: Json | null;
          color: number;
          created_at: string;
          deleted_at: string | null;
          description: string;
          due_on: string | null;
          finished_on: string | null;
          id: string;
          plan_history: Json;
          plan_hours: number;
          repo: string;
          resumed_on: string | null;
          source_row_id: string | null;
          start_on: string | null;
          status: string;
          title: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          area_id: string;
          block_plan?: Json | null;
          color?: number;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          due_on?: string | null;
          finished_on?: string | null;
          id?: string;
          plan_history?: Json;
          plan_hours?: number;
          repo?: string;
          resumed_on?: string | null;
          source_row_id?: string | null;
          start_on?: string | null;
          status: string;
          title: string;
          updated_at?: string;
          user_id?: string;
        };
        Update: {
          area_id?: string;
          block_plan?: Json | null;
          color?: number;
          created_at?: string;
          deleted_at?: string | null;
          description?: string;
          due_on?: string | null;
          finished_on?: string | null;
          id?: string;
          plan_history?: Json;
          plan_hours?: number;
          repo?: string;
          resumed_on?: string | null;
          source_row_id?: string | null;
          start_on?: string | null;
          status?: string;
          title?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "projects_area_id_user_id_fkey";
            columns: ["area_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "project_areas";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      push_log: {
        Row: {
          for_date: string;
          kind: string;
          ref: string;
          sent_at: string;
          user_id: string;
        };
        Insert: {
          for_date: string;
          kind: string;
          ref: string;
          sent_at?: string;
          user_id: string;
        };
        Update: {
          for_date?: string;
          kind?: string;
          ref?: string;
          sent_at?: string;
          user_id?: string;
        };
        Relationships: [];
      };
      push_subscriptions: {
        Row: {
          auth: string;
          created_at: string;
          enabled: boolean;
          endpoint: string;
          id: string;
          label: string;
          last_seen_at: string;
          p256dh: string;
          session_id: string | null;
          user_id: string;
        };
        Insert: {
          auth: string;
          created_at?: string;
          enabled?: boolean;
          endpoint: string;
          id?: string;
          label: string;
          last_seen_at?: string;
          p256dh: string;
          session_id?: string | null;
          user_id?: string;
        };
        Update: {
          auth?: string;
          created_at?: string;
          enabled?: boolean;
          endpoint?: string;
          id?: string;
          label?: string;
          last_seen_at?: string;
          p256dh?: string;
          session_id?: string | null;
          user_id?: string;
        };
        Relationships: [];
      };
      runs: {
        Row: {
          difficulty: number | null;
          distance_km: number | null;
          duration_s: number | null;
          kcal: number | null;
          kind: string;
          session_id: string;
          user_id: string;
          weight_kg_snapshot: number | null;
          feeling: string | null;
        };
        Insert: {
          difficulty?: number | null;
          distance_km?: number | null;
          duration_s?: number | null;
          kcal?: number | null;
          kind?: string;
          session_id: string;
          user_id: string;
          weight_kg_snapshot?: number | null;
          feeling?: string | null;
        };
        Update: {
          difficulty?: number | null;
          distance_km?: number | null;
          duration_s?: number | null;
          kcal?: number | null;
          kind?: string;
          session_id?: string;
          user_id?: string;
          weight_kg_snapshot?: number | null;
          feeling?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "runs_session_id_fkey";
            columns: ["session_id"];
            isOneToOne: true;
            referencedRelation: "sport_sessions";
            referencedColumns: ["id"];
          },
        ];
      };
      sleep_logs: {
        Row: {
          created_at: string | null;
          date: string;
          feeling: number | null;
          note: string | null;
          slept_at: string;
          tags: string[];
          updated_at: string | null;
          user_id: string;
          wakeups: number | null;
          woke_at: string;
        };
        Insert: {
          created_at?: string | null;
          date: string;
          feeling?: number | null;
          note?: string | null;
          slept_at: string;
          tags?: string[];
          updated_at?: string | null;
          user_id: string;
          wakeups?: number | null;
          woke_at: string;
        };
        Update: {
          created_at?: string | null;
          date?: string;
          feeling?: number | null;
          note?: string | null;
          slept_at?: string;
          tags?: string[];
          updated_at?: string | null;
          user_id?: string;
          wakeups?: number | null;
          woke_at?: string;
        };
        Relationships: [];
      };
      sport_views: {
        Row: {
          created_at: string;
          filter: Json;
          id: string;
          name: string;
          position: number;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          filter?: Json;
          id?: string;
          name: string;
          position?: number;
          user_id: string;
        };
        Update: {
          created_at?: string;
          filter?: Json;
          id?: string;
          name?: string;
          position?: number;
          user_id?: string;
        };
        Relationships: [];
      };
      sport_sessions: {
        Row: {
          kcal: number | null;
          started_at: string | null;
          skipped_at: string | null;
          completed: boolean;
          created_at: string | null;
          difficulty: number | null;
          end_local: string | null;
          id: string;
          note: string | null;
          show_in_calendar: boolean;
          start_local: string;
          template_date: string | null;
          template_id: string | null;
          title: string;
          type: string;
          user_id: string;
          draft: boolean;
          skip_reason: string | null;
        };
        Insert: {
          kcal?: number | null;
          started_at?: string | null;
          skipped_at?: string | null;
          completed?: boolean;
          created_at?: string | null;
          difficulty?: number | null;
          end_local?: string | null;
          id?: string;
          note?: string | null;
          show_in_calendar?: boolean;
          start_local: string;
          template_date?: string | null;
          template_id?: string | null;
          title: string;
          type: string;
          user_id: string;
          draft?: boolean;
          skip_reason?: string | null;
        };
        Update: {
          kcal?: number | null;
          started_at?: string | null;
          skipped_at?: string | null;
          completed?: boolean;
          created_at?: string | null;
          difficulty?: number | null;
          end_local?: string | null;
          id?: string;
          note?: string | null;
          show_in_calendar?: boolean;
          start_local?: string;
          template_date?: string | null;
          template_id?: string | null;
          title?: string;
          type?: string;
          user_id?: string;
          draft?: boolean;
          skip_reason?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sport_sessions_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "workout_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      template_skips: {
        Row: {
          date: string;
          template_id: string;
          trip_id: string | null;
          user_id: string;
        };
        Insert: {
          date: string;
          template_id: string;
          trip_id?: string | null;
          user_id: string;
        };
        Update: {
          date?: string;
          template_id?: string;
          trip_id?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "template_skips_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "workout_templates";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "template_skips_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      tasks: {
        Row: {
          block_id: string;
          created_at: string | null;
          done: boolean;
          done_at: string | null;
          due_date: string | null;
          id: string;
          occurrence_date: string;
          position: number;
          project_task_id: string | null;
          title: string;
          user_id: string;
        };
        Insert: {
          block_id: string;
          created_at?: string | null;
          done?: boolean;
          done_at?: string | null;
          due_date?: string | null;
          id?: string;
          occurrence_date: string;
          position?: number;
          project_task_id?: string | null;
          title: string;
          user_id: string;
        };
        Update: {
          block_id?: string;
          created_at?: string | null;
          done?: boolean;
          done_at?: string | null;
          due_date?: string | null;
          id?: string;
          occurrence_date?: string;
          position?: number;
          project_task_id?: string | null;
          title?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "tasks_block_id_fkey";
            columns: ["block_id"];
            isOneToOne: false;
            referencedRelation: "blocks";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tasks_project_task_id_fkey";
            columns: ["project_task_id"];
            isOneToOne: false;
            referencedRelation: "project_tasks";
            referencedColumns: ["id"];
          },
        ];
      };
      vaults: {
        Row: {
          created_at: string;
          generation: number;
          kdf: Json;
          status: string;
          updated_at: string;
          user_id: string;
          wrap_iv: string;
          wrapped_key: string;
        };
        Insert: {
          created_at?: string;
          generation?: number;
          kdf?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string;
          wrap_iv?: string;
          wrapped_key?: string;
        };
        Update: {
          created_at?: string;
          generation?: number;
          kdf?: Json;
          status?: string;
          updated_at?: string;
          user_id?: string;
          wrap_iv?: string;
          wrapped_key?: string;
        };
        Relationships: [];
      };
      workout_template_items: {
        Row: {
          exercise_id: string;
          id: string;
          position: number;
          reps_text: string;
          rest_s: number;
          sets_count: number;
          template_id: string;
          user_id: string;
        };
        Insert: {
          exercise_id: string;
          id?: string;
          position: number;
          reps_text?: string;
          rest_s?: number;
          sets_count: number;
          template_id: string;
          user_id: string;
        };
        Update: {
          exercise_id?: string;
          id?: string;
          position?: number;
          reps_text?: string;
          rest_s?: number;
          sets_count?: number;
          template_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "workout_template_items_exercise_id_fkey";
            columns: ["exercise_id"];
            isOneToOne: false;
            referencedRelation: "exercises";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "workout_template_items_template_id_fkey";
            columns: ["template_id"];
            isOneToOne: false;
            referencedRelation: "workout_templates";
            referencedColumns: ["id"];
          },
        ];
      };
      workout_templates: {
        Row: {
          created_at: string | null;
          id: string;
          last_used_at: string | null;
          name: string;
          start_time: string;
          user_id: string;
          weekdays: number[];
          plan_since: string;
        };
        Insert: {
          created_at?: string | null;
          id?: string;
          last_used_at?: string | null;
          name: string;
          start_time?: string;
          user_id: string;
          weekdays?: number[];
          plan_since?: string;
        };
        Update: {
          created_at?: string | null;
          id?: string;
          last_used_at?: string | null;
          name?: string;
          start_time?: string;
          user_id?: string;
          weekdays?: number[];
          plan_since?: string;
        };
        Relationships: [];
      };
      trips: {
        Row: {
          budget: number;
          color: string;
          country: string;
          created_at: string;
          deleted_at: string | null;
          end_date: string;
          id: string;
          in_calendar: boolean;
          in_money: boolean;
          keep: string[];
          lat: number | null;
          lon: number | null;
          packing_seen: boolean;
          people: number;
          restored: string[];
          route: string;
          start_date: string;
          stay: string;
          stay_address: string;
          stay_lat: number | null;
          stay_lon: number | null;
          template: string | null;
          title: string;
          tz: string | null;
          user_id: string;
        };
        Insert: {
          budget: number;
          color?: string;
          country?: string;
          created_at?: string;
          deleted_at?: string | null;
          end_date: string;
          id?: string;
          in_calendar?: boolean;
          in_money?: boolean;
          keep?: string[];
          lat?: number | null;
          lon?: number | null;
          packing_seen?: boolean;
          people?: number;
          restored?: string[];
          route?: string;
          start_date: string;
          stay?: string;
          stay_address?: string;
          stay_lat?: number | null;
          stay_lon?: number | null;
          template?: string | null;
          title: string;
          tz?: string | null;
          user_id?: string;
        };
        Update: {
          budget?: number;
          color?: string;
          country?: string;
          created_at?: string;
          deleted_at?: string | null;
          end_date?: string;
          id?: string;
          in_calendar?: boolean;
          in_money?: boolean;
          keep?: string[];
          lat?: number | null;
          lon?: number | null;
          packing_seen?: boolean;
          people?: number;
          restored?: string[];
          route?: string;
          start_date?: string;
          stay?: string;
          stay_address?: string;
          stay_lat?: number | null;
          stay_lon?: number | null;
          template?: string | null;
          title?: string;
          tz?: string | null;
          user_id?: string;
        };
        Relationships: [

        ];
      };
      trip_points: {
        Row: {
          address: string;
          at_stay: boolean;
          cost: number;
          created_at: string;
          day: number;
          deleted_at: string | null;
          end_min: number | null;
          id: string;
          in_calendar: boolean;
          kind: string;
          lat: number | null;
          lon: number | null;
          place: string;
          route: Json | null;
          start_min: number | null;
          title: string;
          travel: string | null;
          trip_id: string;
          user_id: string;
        };
        Insert: {
          address?: string;
          at_stay?: boolean;
          cost?: number;
          created_at?: string;
          day: number;
          deleted_at?: string | null;
          end_min?: number | null;
          id?: string;
          in_calendar?: boolean;
          kind?: string;
          lat?: number | null;
          lon?: number | null;
          place?: string;
          route?: Json | null;
          start_min?: number | null;
          title: string;
          travel?: string | null;
          trip_id: string;
          user_id?: string;
        };
        Update: {
          address?: string;
          at_stay?: boolean;
          cost?: number;
          created_at?: string;
          day?: number;
          deleted_at?: string | null;
          end_min?: number | null;
          id?: string;
          in_calendar?: boolean;
          kind?: string;
          lat?: number | null;
          lon?: number | null;
          place?: string;
          route?: Json | null;
          start_min?: number | null;
          title?: string;
          travel?: string | null;
          trip_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_points_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      trash_items: {
        Row: { deleted_at: string; detail: string; id: string; inside: number; kind: string; payload: Json; title: string; user_id: string };
        Insert: { deleted_at?: string; detail?: string; id: string; inside?: number; kind: string; payload: Json; title: string; user_id?: string };
        Update: { deleted_at?: string; detail?: string; id?: string; inside?: number; kind?: string; payload?: Json; title?: string; user_id?: string };
        Relationships: [];
      };
      trash_restores: {
        Row: { id: string; restored_at: string; title: string; user_id: string };
        Insert: { id?: string; restored_at?: string; title: string; user_id?: string };
        Update: { id?: string; restored_at?: string; title?: string; user_id?: string };
        Relationships: [];
      };
      trip_bookings: {
        Row: {
          code: string;
          created_at: string;
          date: string | null;
          date2: string | null;
          deleted_at: string | null;
          details: string;
          due_date: string | null;
          end2: number | null;
          end_min: number | null;
          id: string;
          in_calendar: boolean;
          kind: string;
          per: string;
          price: number;
          start2: number | null;
          start_min: number | null;
          title: string;
          trip_id: string;
          user_id: string;
        };
        Insert: {
          code?: string;
          created_at?: string;
          date?: string | null;
          date2?: string | null;
          deleted_at?: string | null;
          details?: string;
          due_date?: string | null;
          end2?: number | null;
          end_min?: number | null;
          id?: string;
          in_calendar?: boolean;
          kind: string;
          per?: string;
          price?: number;
          start2?: number | null;
          start_min?: number | null;
          title: string;
          trip_id: string;
          user_id?: string;
        };
        Update: {
          code?: string;
          created_at?: string;
          date?: string | null;
          date2?: string | null;
          deleted_at?: string | null;
          details?: string;
          due_date?: string | null;
          end2?: number | null;
          end_min?: number | null;
          id?: string;
          in_calendar?: boolean;
          kind?: string;
          per?: string;
          price?: number;
          start2?: number | null;
          start_min?: number | null;
          title?: string;
          trip_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_bookings_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
      trip_items: {
        Row: {
          done: boolean;
          from_template: boolean;
          grp: string;
          id: string;
          position: number;
          title: string;
          trip_id: string;
          user_id: string;
        };
        Insert: {
          done?: boolean;
          from_template?: boolean;
          grp: string;
          id?: string;
          position?: number;
          title: string;
          trip_id: string;
          user_id?: string;
        };
        Update: {
          done?: boolean;
          from_template?: boolean;
          grp?: string;
          id?: string;
          position?: number;
          title?: string;
          trip_id?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "trip_items_trip_id_user_id_fkey";
            columns: ["trip_id", "user_id"];
            isOneToOne: false;
            referencedRelation: "trips";
            referencedColumns: ["id", "user_id"];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      add_event_notification: {
        Args: {
          p_kind: string;
          p_ref: string;
          p_title: string;
          p_body: string;
          p_url: string;
        };
        Returns: boolean;
      };
      assistant_cost_limit: {
        Args: { p_plan: string };
        Returns: number;
      };
      assistant_limit: {
        Args: { p_kind: string; p_plan: string };
        Returns: number;
      };
      assistant_spent: {
        Args: { p_user: string };
        Returns: number;
      };
      assistant_usage: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      assistant_used: {
        Args: { p_kind: string; p_user: string };
        Returns: number;
      };
      block_snapshot: {
        Args: { p_block: string };
        Returns: Json | null;
      };
      change_field_type: {
        Args: {
          p_config: Json;
          p_field_id: string;
          p_type: string;
          p_values: Json;
        };
        Returns: undefined;
      };
      claim_pending_pages: {
        Args: { p_available: string[] };
        Returns: string[];
      };
      claim_due_notifications: {
        Args: { p_now: string; p_push?: boolean; p_user?: string };
        Returns: {
          auth: string;
          body: string;
          endpoint: string;
          kind: string;
          p256dh: string;
          tag: string;
          title: string;
          url: string;
        }[];
      };
      complete_onboarding: {
        Args: { p_categories: Json };
        Returns: undefined;
      };
      copy_restored: {
        Args: { p_from: string; p_new: string; p_old: string };
        Returns: undefined;
      };
      count_secrets: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      count_vault_secrets: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      create_page: {
        Args: {
          p_blocks: Json;
          p_color?: string | null;
          p_description?: string;
          p_icon: string;
          p_template_key: string | null;
          p_title: string;
        };
        Returns: string;
      };
      delete_field: {
        Args: { p_field_id: string };
        Returns: undefined;
      };
      delete_page_rows: {
        Args: { p_ids: string[] };
        Returns: string[];
      };
      dispatch_image_cleanup: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      export_health_data: {
        Args: Record<PropertyKey, never>;
        Returns: Json;
      };
      insert_page_rows: {
        Args: { p_block_id: string; p_rows: Json };
        Returns: undefined;
      };
      purge_page_rows: {
        Args: { p_block_id: string; p_field_ids: string[]; p_ids: string[] };
        Returns: undefined;
      };
      reserve_assistant_request: {
        Args: { p_conversation: string | null; p_kind: string; p_user: string };
        Returns: Json;
      };
      reserve_assistant_return: {
        Args: { p_conversation: string | null; p_user: string };
        Returns: Json;
      };
      reserve_assistant_voice: {
        Args: { p_cost: number; p_user: string };
        Returns: Json;
      };
      restore_field: {
        Args: {
          p_block_id: string;
          p_field: Json;
          p_settings: Json | null;
          p_values: Json;
        };
        Returns: undefined;
      };
      restore_page_rows: {
        Args: { p_ids: string[] };
        Returns: undefined;
      };
      save_row_body: {
        Args: { p_body: Json; p_removed?: string[]; p_restored?: string[]; p_row_id: string; p_version: number };
        Returns: number;
      };
      save_page_body: {
        Args: { p_body: Json; p_page_id: string; p_removed: string[]; p_restored: string[]; p_version: number };
        Returns: number;
      };
      create_page_database: {
        Args: { p_content: Json; p_fields: Json; p_id: string; p_page_id: string; p_row_id: string | null; p_rows: Json };
        Returns: undefined;
      };
      set_page_database: {
        Args: { p_block_id: string; p_content: Json; p_fields: Json; p_rows: Json };
        Returns: undefined;
      };
      clone_page_database: {
        Args: { p_from: string; p_id: string; p_page_id: string; p_row_id: string | null };
        Returns: undefined;
      };
      duplicate_page: {
        Args: { p_page_id: string; p_title: string };
        Returns: string;
      };
      trash_page_databases: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; title: string | null; page_title: string; rows: number; deleted_at: string }[];
      };
      move_page_rows: {
        Args: { p_block_id: string; p_positions: Json; p_parents: Json; p_values: Json; p_settings: Json | null };
        Returns: undefined;
      };
      set_row_values: {
        Args: { p_block_id: string; p_values: Json };
        Returns: number;
      };
      add_field_option: {
        Args: { p_field_id: string; p_option: Json; p_row_ids: string[] };
        Returns: Json;
      };
      trash_page_rows: {
        Args: Record<PropertyKey, never>;
        Returns: { id: string; title: string | null; page_title: string; deleted_at: string; children: number; module: string | null }[];
      };
      stale_account_files: {
        Args: { p_limit: number };
        Returns: { bucket: string; path: string }[];
      };
      stale_page_images: {
        Args: { p_limit: number };
        Returns: string[];
      };
      delete_money_category: {
        Args: {
          p_id: string;
          p_to: string;
        };
        Returns: string[];
      };
      delete_password_category: {
        Args: { p_id: string; p_to: string | null };
        Returns: Json;
      };
      delete_food_product: {
        Args: { p_id: string };
        Returns: undefined;
      };
      delete_food_recipe: {
        Args: { p_from: string; p_id: string };
        Returns: Json;
      };
      food_apply_entries: {
        Args: { p_delete: string[]; p_upsert: Json };
        Returns: Json;
      };
      save_meal_plan: {
        Args: { p_entries: Json; p_recipes: Json };
        Returns: undefined;
      };
      undo_meal_plan: {
        Args: { p_entries: string[]; p_recipes: string[] };
        Returns: undefined;
      };
      save_food_recipe: {
        Args: { p_id: string | null; p_items: Json; p_recipe: Json };
        Returns: string;
      };
      undo_delete_food_recipe: {
        Args: { p_entries: Json; p_id: string };
        Returns: undefined;
      };
      delete_project_area: {
        Args: { p_id: string; p_to: string | null };
        Returns: Json;
      };
      dispatch_notifications: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      end_future_blocks: {
        Args: {
          p_after?: string | null;
          p_blocks: string[];
          p_keep_foreign?: boolean;
          p_now: string;
        };
        Returns: Json;
      };
      end_learn_blocks: {
        Args: { p_course: string; p_now: string };
        Returns: Json;
      };
      ensure_learn: {
        Args: { p_books: Json; p_goal: number | null };
        Returns: boolean;
      };
      ensure_money: {
        Args: { p_month: string };
        Returns: undefined;
      };
      ensure_projects: {
        Args: { p_areas: string[]; p_projects: Json };
        Returns: boolean;
      };
      ensure_subscriptions_page: {
        Args: { p_blocks: Json };
        Returns: string;
      };
      ensure_passwords_page: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      list_my_sessions: {
        Args: Record<PropertyKey, never>;
        Returns: {
          created_at: string;
          id: string;
          ip: string | null;
          is_current: boolean;
          last_active_at: string;
          user_agent: string | null;
        }[];
      };
      money_account_use: {
        Args: Record<PropertyKey, never>;
        Returns: {
          account_id: string;
          n: number;
        }[];
      };
      money_balances: {
        Args: { p_at: string };
        Returns: {
          account_id: string;
          balance: number;
        }[];
      };
      money_months: {
        Args: Record<PropertyKey, never>;
        Returns: {
          category_id: string | null;
          kind: string;
          month: string;
          n: number;
          total: number;
        }[];
      };
      my_has_password: {
        Args: Record<PropertyKey, never>;
        Returns: boolean;
      };
      move_category: {
        Args: {
          p_dir: number;
          p_id: string;
        };
        Returns: undefined;
      };
      project_category: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      project_now: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      project_today: {
        Args: Record<PropertyKey, never>;
        Returns: string;
      };
      purge_deleted_accounts: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      purge_trash: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      remove_money_account: {
        Args: { p_id: string };
        Returns: Json;
      };
      remove_push_subscriptions: {
        Args: { p_endpoints: string[]; p_secret: string };
        Returns: number;
      };
      reorder_fields: {
        Args: {
          p_block_id: string;
          p_ids: string[];
        };
        Returns: undefined;
      };
      move_page: {
        Args: { p_ids: string[]; p_page_id: string; p_favorite: boolean };
        Returns: undefined;
      };
      reorder_pages: {
        Args: { p_ids: string[] };
        Returns: undefined;
      };
      restore_blocks: {
        Args: { p_items: Json };
        Returns: undefined;
      };
      restore_money_category: {
        Args: {
          p_from: string;
          p_id: string;
          p_moved: string[];
        };
        Returns: undefined;
      };
      revoke_my_session: {
        Args: { p_session_id: string };
        Returns: boolean;
      };
      reset_vault: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      save_learn_course: {
        Args: {
          p_blocks: Json | null;
          p_course: Json;
          p_expected: string | null;
          p_id: string | null;
          p_log: Json | null;
        };
        Returns: Json;
      };
      save_money_account: {
        Args: {
          p_balance: number | null;
          p_bank: string;
          p_default: boolean;
          p_id: string | null;
          p_kind: string;
          p_name: string;
          p_start_date: string | null;
          p_today: string;
        };
        Returns: Json;
      };
      save_money_category: {
        Args: {
          p_color: string;
          p_id: string | null;
          p_limit: number | null;
          p_month: string;
          p_name: string;
        };
        Returns: Json;
      };
      save_money_subscription: {
        Args: {
          p_account: string | null;
          p_block: string | null;
          p_remind: boolean;
          p_row: string | null;
          p_values: Json;
        };
        Returns: string;
      };
      save_password_category: {
        Args: { p_id: string | null; p_name: string };
        Returns: string;
      };
      save_project: {
        Args: {
          p_change: Json;
          p_expected: string | null;
          p_id: string | null;
        };
        Returns: Json;
      };
      save_phone_device: {
        Args: { p_label: string; p_token: string };
        Returns: string;
      };
      save_push_subscription: {
        Args: {
          p_auth: string;
          p_endpoint: string;
          p_label: string;
          p_p256dh: string;
        };
        Returns: string;
      };
      set_block_project: {
        Args: {
          p_block: string;
          p_origin: string | null;
          p_project: string | null;
        };
        Returns: undefined;
      };
      split_block_series: {
        Args: {
          p_block_id: string;
          p_delete: boolean;
          p_from: string;
          p_patch: Json;
        };
        Returns: string;
      };
      start_learn_blocks: {
        Args: { p_blocks: Json; p_course: string };
        Returns: string;
      };
      undo_delete_password_category: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      undo_delete_project_area: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      undo_block_changes: {
        Args: { p_remove: string[]; p_restore: Json };
        Returns: undefined;
      };
      undo_learn_course: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      undo_money_account: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      undo_money_category: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      undo_money_subscription: {
        Args: {
          p_account: string | null;
          p_at: string;
          p_remind: boolean;
          p_row: string;
          p_values: Json;
        };
        Returns: undefined;
      };
      undo_project: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      create_trip: {
        Args: { p: Json };
        Returns: Json;
      };
      undo_create_trip: {
        Args: { p_undo: Json };
        Returns: undefined;
      };
      update_trip: {
        Args: { p: Json; p_id: string; p_items: Json | null };
        Returns: undefined;
      };
      delete_trip: {
        Args: { p_id: string; p_payments: string | null };
        Returns: undefined;
      };
      empty_trash: {
        Args: { p_before: string };
        Returns: undefined;
      };
      trash_habit: {
        Args: { p_id: string };
        Returns: undefined;
      };
      trash_block: {
        Args: { p_id: string };
        Returns: undefined;
      };
      restore_trash_item: {
        Args: { p_id: string };
        Returns: undefined;
      };
      restore_trip: {
        Args: { p_id: string };
        Returns: undefined;
      };
      trip_snapshot: {
        Args: { p_id: string };
        Returns: Json | null;
      };
      trip_restore: {
        Args: { p_snapshot: Json };
        Returns: undefined;
      };
      save_trip_booking: {
        Args: { p: Json };
        Returns: string;
      };
      delete_trip_booking: {
        Args: { p_id: string; p_keep: boolean };
        Returns: undefined;
      };
      sync_trip_skips: {
        Args: Record<PropertyKey, never>;
        Returns: undefined;
      };
      upgrade_assistant_request: {
        Args: { p_id: string; p_user: string };
        Returns: Json;
      };
      take_auth_attempt: {
        Args: { p_key: string; p_max: number; p_window: string };
        Returns: boolean;
      };
      verify_my_password: {
        Args: { p_password: string };
        Returns: boolean;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

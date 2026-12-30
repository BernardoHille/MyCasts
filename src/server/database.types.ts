export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[]

export type Database = {
  public: {
    Tables: {
      bookmarks: {
        Row: {
          client_ms: number
          episode_id: string | null
          id: string
          owner_id: string
          payload: Json | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          episode_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          episode_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'bookmarks_owner_id_episode_id_fkey'
            columns: ['owner_id', 'episode_id']
            isOneToOne: false
            referencedRelation: 'episodes'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      episodes: {
        Row: {
          client_ms: number
          duration_ms: number | null
          feed_id: string | null
          file_id: string | null
          id: string
          owner_id: string
          payload: Json | null
          podcast_id: string | null
          provider: string | null
          published: string | null
          revision: number
          title: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          duration_ms?: never
          feed_id?: never
          file_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          podcast_id?: never
          provider?: never
          published?: never
          revision: number
          title?: never
          updated_at?: string
        }
        Update: {
          client_ms?: number
          duration_ms?: never
          feed_id?: never
          file_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          podcast_id?: never
          provider?: never
          published?: never
          revision?: number
          title?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'episodes_owner_id_feed_id_fkey'
            columns: ['owner_id', 'feed_id']
            isOneToOne: false
            referencedRelation: 'rss_feeds'
            referencedColumns: ['owner_id', 'id']
          },
          {
            foreignKeyName: 'episodes_owner_id_podcast_id_fkey'
            columns: ['owner_id', 'podcast_id']
            isOneToOne: false
            referencedRelation: 'podcasts'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      listening_sessions: {
        Row: {
          client_ms: number
          elapsed_ms: number | null
          episode_id: string | null
          id: string
          owner_id: string
          payload: Json | null
          revision: number
          started_ms: number | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          elapsed_ms?: never
          episode_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision: number
          started_ms?: never
          updated_at?: string
        }
        Update: {
          client_ms?: number
          elapsed_ms?: never
          episode_id?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision?: number
          started_ms?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'listening_sessions_owner_id_episode_id_fkey'
            columns: ['owner_id', 'episode_id']
            isOneToOne: false
            referencedRelation: 'episodes'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      playback_progress: {
        Row: {
          client_ms: number
          completed: boolean | null
          id: string
          owner_id: string
          payload: Json | null
          position_ms: number | null
          revision: number
          session_id: string | null
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          completed?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          position_ms?: never
          revision: number
          session_id?: never
          updated_at?: string
        }
        Update: {
          client_ms?: number
          completed?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          position_ms?: never
          revision?: number
          session_id?: never
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'playback_progress_owner_id_id_fkey'
            columns: ['owner_id', 'id']
            isOneToOne: true
            referencedRelation: 'episodes'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      playback_queue: {
        Row: {
          client_ms: number
          current_episode: string | null
          id: string
          owner_id: string
          payload: Json | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          current_episode?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          current_episode?: never
          id?: string
          owner_id?: string
          payload?: Json | null
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'playback_queue_owner_id_current_episode_fkey'
            columns: ['owner_id', 'current_episode']
            isOneToOne: false
            referencedRelation: 'episodes'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      playlists: {
        Row: {
          client_ms: number
          id: string
          owner_id: string
          payload: Json | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          id?: string
          owner_id?: string
          payload?: Json | null
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          id?: string
          owner_id?: string
          payload?: Json | null
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
      podcasts: {
        Row: {
          client_ms: number
          id: string
          name: string | null
          owner_id: string
          payload: Json | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          id?: string
          name?: never
          owner_id?: string
          payload?: Json | null
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          id?: string
          name?: never
          owner_id?: string
          payload?: Json | null
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
      rss_feeds: {
        Row: {
          client_ms: number
          id: string
          owner_id: string
          payload: Json | null
          podcast_id: string | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          id?: string
          owner_id?: string
          payload?: Json | null
          podcast_id?: never
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          id?: string
          owner_id?: string
          payload?: Json | null
          podcast_id?: never
          revision?: number
          updated_at?: string
        }
        Relationships: [
          {
            foreignKeyName: 'rss_feeds_owner_id_podcast_id_fkey'
            columns: ['owner_id', 'podcast_id']
            isOneToOne: false
            referencedRelation: 'podcasts'
            referencedColumns: ['owner_id', 'id']
          },
        ]
      }
      user_settings: {
        Row: {
          client_ms: number
          id: string
          owner_id: string
          payload: Json | null
          revision: number
          updated_at: string
        }
        ComputedFields: never
        Insert: {
          client_ms: number
          id?: string
          owner_id?: string
          payload?: Json | null
          revision: number
          updated_at?: string
        }
        Update: {
          client_ms?: number
          id?: string
          owner_id?: string
          payload?: Json | null
          revision?: number
          updated_at?: string
        }
        Relationships: []
      }
    }
    Views: {
      mycasts_changes: {
        Row: {
          changed: number | null
          data: Json | null
          id: string | null
          kind: string | null
          revision: number | null
        }
        ComputedFields: never
        Relationships: []
      }
    }
    Functions: {
      mycasts_owner: { Args: Record<PropertyKey, never>; Returns: boolean }
      mycasts_sync: { Args: { batch: Json; cursor_rev: number }; Returns: Json }
    }
    Enums: {
      [_ in never]: never
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {},
  },
} as const

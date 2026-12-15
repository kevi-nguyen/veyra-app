/** Generated from the canonical Supabase schema; shared by every client. */
export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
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
      app_admins: {
        Row: {
          created_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'app_admins_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      blocks: {
        Row: {
          blocked_id: string;
          blocker_id: string;
          created_at: string;
        };
        Insert: {
          blocked_id: string;
          blocker_id: string;
          created_at?: string;
        };
        Update: {
          blocked_id?: string;
          blocker_id?: string;
          created_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'blocks_blocked_id_fkey';
            columns: ['blocked_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'blocks_blocker_id_fkey';
            columns: ['blocker_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      capsule_appreciations: {
        Row: {
          capsule_id: string;
          created_at: string;
          user_id: string;
        };
        Insert: {
          capsule_id: string;
          created_at?: string;
          user_id: string;
        };
        Update: {
          capsule_id?: string;
          created_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'capsule_appreciations_capsule_id_fkey';
            columns: ['capsule_id'];
            isOneToOne: false;
            referencedRelation: 'capsules';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'capsule_appreciations_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      capsule_block_pieces: {
        Row: {
          alt_text: string | null;
          block_id: string;
          caption: string | null;
          created_at: string;
          crop_mode: string | null;
          focal_x: number | null;
          focal_y: number | null;
          piece_id: string;
          position: number;
        };
        Insert: {
          alt_text?: string | null;
          block_id: string;
          caption?: string | null;
          created_at?: string;
          crop_mode?: string | null;
          focal_x?: number | null;
          focal_y?: number | null;
          piece_id: string;
          position?: number;
        };
        Update: {
          alt_text?: string | null;
          block_id?: string;
          caption?: string | null;
          created_at?: string;
          crop_mode?: string | null;
          focal_x?: number | null;
          focal_y?: number | null;
          piece_id?: string;
          position?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'capsule_block_pieces_block_id_fkey';
            columns: ['block_id'];
            isOneToOne: false;
            referencedRelation: 'capsule_blocks';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'capsule_block_pieces_piece_id_fkey';
            columns: ['piece_id'];
            isOneToOne: false;
            referencedRelation: 'pieces';
            referencedColumns: ['id'];
          },
        ];
      };
      capsule_blocks: {
        Row: {
          block_type: string;
          config: Json;
          created_at: string;
          id: string;
          position: number;
          revision_id: string;
          updated_at: string;
          variant: string | null;
        };
        Insert: {
          block_type: string;
          config?: Json;
          created_at?: string;
          id?: string;
          position: number;
          revision_id: string;
          updated_at?: string;
          variant?: string | null;
        };
        Update: {
          block_type?: string;
          config?: Json;
          created_at?: string;
          id?: string;
          position?: number;
          revision_id?: string;
          updated_at?: string;
          variant?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'capsule_blocks_revision_id_fkey';
            columns: ['revision_id'];
            isOneToOne: false;
            referencedRelation: 'capsule_revisions';
            referencedColumns: ['id'];
          },
        ];
      };
      capsule_revisions: {
        Row: {
          accent_color: string | null;
          background_color: string | null;
          capsule_id: string;
          cover_piece_id: string | null;
          created_at: string;
          deck: string | null;
          id: string;
          published_at: string | null;
          revision_number: number;
          state: string;
          text_color: string | null;
          theme_key: string | null;
          title: string;
          updated_at: string;
        };
        Insert: {
          accent_color?: string | null;
          background_color?: string | null;
          capsule_id: string;
          cover_piece_id?: string | null;
          created_at?: string;
          deck?: string | null;
          id?: string;
          published_at?: string | null;
          revision_number: number;
          state?: string;
          text_color?: string | null;
          theme_key?: string | null;
          title: string;
          updated_at?: string;
        };
        Update: {
          accent_color?: string | null;
          background_color?: string | null;
          capsule_id?: string;
          cover_piece_id?: string | null;
          created_at?: string;
          deck?: string | null;
          id?: string;
          published_at?: string | null;
          revision_number?: number;
          state?: string;
          text_color?: string | null;
          theme_key?: string | null;
          title?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'capsule_revisions_capsule_id_fkey';
            columns: ['capsule_id'];
            isOneToOne: false;
            referencedRelation: 'capsules';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'capsule_revisions_cover_piece_id_fkey';
            columns: ['cover_piece_id'];
            isOneToOne: false;
            referencedRelation: 'pieces';
            referencedColumns: ['id'];
          },
        ];
      };
      capsules: {
        Row: {
          created_at: string;
          current_draft_revision_id: string | null;
          current_published_revision_id: string | null;
          id: string;
          slug: string;
          status: Database['public']['Enums']['content_status'];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          current_draft_revision_id?: string | null;
          current_published_revision_id?: string | null;
          id?: string;
          slug: string;
          status?: Database['public']['Enums']['content_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          current_draft_revision_id?: string | null;
          current_published_revision_id?: string | null;
          id?: string;
          slug?: string;
          status?: Database['public']['Enums']['content_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'capsules_current_draft_fkey';
            columns: ['id', 'current_draft_revision_id'];
            isOneToOne: false;
            referencedRelation: 'capsule_revisions';
            referencedColumns: ['capsule_id', 'id'];
          },
          {
            foreignKeyName: 'capsules_current_published_fkey';
            columns: ['id', 'current_published_revision_id'];
            isOneToOne: false;
            referencedRelation: 'capsule_revisions';
            referencedColumns: ['capsule_id', 'id'];
          },
          {
            foreignKeyName: 'capsules_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      editorial_features: {
        Row: {
          created_at: string;
          created_by: string | null;
          ends_at: string | null;
          id: string;
          label: string | null;
          position: number;
          starts_at: string;
          target_id: string;
          target_type: string;
        };
        Insert: {
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          id?: string;
          label?: string | null;
          position?: number;
          starts_at?: string;
          target_id: string;
          target_type: string;
        };
        Update: {
          created_at?: string;
          created_by?: string | null;
          ends_at?: string | null;
          id?: string;
          label?: string | null;
          position?: number;
          starts_at?: string;
          target_id?: string;
          target_type?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'editorial_features_created_by_fkey';
            columns: ['created_by'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      follows: {
        Row: {
          created_at: string;
          follower_id: string;
          following_id: string;
        };
        Insert: {
          created_at?: string;
          follower_id: string;
          following_id: string;
        };
        Update: {
          created_at?: string;
          follower_id?: string;
          following_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'follows_follower_id_fkey';
            columns: ['follower_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'follows_following_id_fkey';
            columns: ['following_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      image_pieces: {
        Row: {
          asset_id: string;
          default_alt_text: string | null;
          piece_id: string;
        };
        Insert: {
          asset_id: string;
          default_alt_text?: string | null;
          piece_id: string;
        };
        Update: {
          asset_id?: string;
          default_alt_text?: string | null;
          piece_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'image_pieces_asset_id_fkey';
            columns: ['asset_id'];
            isOneToOne: true;
            referencedRelation: 'visual_assets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'image_pieces_piece_id_fkey';
            columns: ['piece_id'];
            isOneToOne: true;
            referencedRelation: 'pieces';
            referencedColumns: ['id'];
          },
        ];
      };
      media_cleanup_jobs: {
        Row: {
          asset_id: string | null;
          attempts: number;
          claimed_at: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          last_error: string | null;
          owner_id: string | null;
          piece_id: string | null;
          state: string;
          storage_path: string | null;
        };
        Insert: {
          asset_id?: string | null;
          attempts?: number;
          claimed_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          owner_id?: string | null;
          piece_id?: string | null;
          state?: string;
          storage_path?: string | null;
        };
        Update: {
          asset_id?: string | null;
          attempts?: number;
          claimed_at?: string | null;
          completed_at?: string | null;
          created_at?: string;
          id?: string;
          last_error?: string | null;
          owner_id?: string | null;
          piece_id?: string | null;
          state?: string;
          storage_path?: string | null;
        };
        Relationships: [];
      };
      pieces: {
        Row: {
          created_at: string;
          id: string;
          kind: string;
          status: Database['public']['Enums']['content_status'];
          updated_at: string;
          user_id: string;
        };
        Insert: {
          created_at?: string;
          id?: string;
          kind?: string;
          status?: Database['public']['Enums']['content_status'];
          updated_at?: string;
          user_id: string;
        };
        Update: {
          created_at?: string;
          id?: string;
          kind?: string;
          status?: Database['public']['Enums']['content_status'];
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'pieces_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profile_capsules: {
        Row: {
          capsule_id: string;
          created_at: string;
          is_visible: boolean;
          position: number;
          presentation_variant: string | null;
          user_id: string;
        };
        Insert: {
          capsule_id: string;
          created_at?: string;
          is_visible?: boolean;
          position?: number;
          presentation_variant?: string | null;
          user_id: string;
        };
        Update: {
          capsule_id?: string;
          created_at?: string;
          is_visible?: boolean;
          position?: number;
          presentation_variant?: string | null;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'profile_capsules_capsule_id_fkey';
            columns: ['capsule_id'];
            isOneToOne: false;
            referencedRelation: 'capsules';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'profile_capsules_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      profiles: {
        Row: {
          avatar_path: string | null;
          bio: string | null;
          created_at: string;
          display_name: string | null;
          id: string;
          is_published: boolean;
          manifesto: string | null;
          onboarding_completed_at: string | null;
          published_at: string | null;
          updated_at: string;
          username: string | null;
          world_title: string | null;
        };
        Insert: {
          avatar_path?: string | null;
          bio?: string | null;
          created_at?: string;
          display_name?: string | null;
          id: string;
          is_published?: boolean;
          manifesto?: string | null;
          onboarding_completed_at?: string | null;
          published_at?: string | null;
          updated_at?: string;
          username?: string | null;
          world_title?: string | null;
        };
        Update: {
          avatar_path?: string | null;
          bio?: string | null;
          created_at?: string;
          display_name?: string | null;
          id?: string;
          is_published?: boolean;
          manifesto?: string | null;
          onboarding_completed_at?: string | null;
          published_at?: string | null;
          updated_at?: string;
          username?: string | null;
          world_title?: string | null;
        };
        Relationships: [];
      };
      reports: {
        Row: {
          created_at: string;
          details: string | null;
          id: string;
          reason: string;
          reporter_id: string | null;
          reviewed_at: string | null;
          status: Database['public']['Enums']['report_status'];
          target_id: string;
          target_type: Database['public']['Enums']['report_target_type'];
        };
        Insert: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason: string;
          reporter_id?: string | null;
          reviewed_at?: string | null;
          status?: Database['public']['Enums']['report_status'];
          target_id: string;
          target_type: Database['public']['Enums']['report_target_type'];
        };
        Update: {
          created_at?: string;
          details?: string | null;
          id?: string;
          reason?: string;
          reporter_id?: string | null;
          reviewed_at?: string | null;
          status?: Database['public']['Enums']['report_status'];
          target_id?: string;
          target_type?: Database['public']['Enums']['report_target_type'];
        };
        Relationships: [
          {
            foreignKeyName: 'reports_reporter_id_fkey';
            columns: ['reporter_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      visual_asset_ai_meta: {
        Row: {
          ai_prompt: string | null;
          asset_id: string;
          created_at: string;
          updated_at: string;
        };
        Insert: {
          ai_prompt?: string | null;
          asset_id: string;
          created_at?: string;
          updated_at?: string;
        };
        Update: {
          ai_prompt?: string | null;
          asset_id?: string;
          created_at?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'visual_asset_ai_meta_asset_id_fkey';
            columns: ['asset_id'];
            isOneToOne: true;
            referencedRelation: 'visual_assets';
            referencedColumns: ['id'];
          },
        ];
      };
      visual_assets: {
        Row: {
          ai_tool: string | null;
          blur_hash: string | null;
          created_at: string;
          height: number | null;
          id: string;
          origin_type: Database['public']['Enums']['origin_type'];
          parent_asset_id: string | null;
          source_creator_name: string | null;
          source_platform: string | null;
          source_url: string | null;
          status: Database['public']['Enums']['content_status'];
          storage_path: string;
          updated_at: string;
          user_id: string;
          verification_level: Database['public']['Enums']['verification_level'];
          width: number | null;
        };
        Insert: {
          ai_tool?: string | null;
          blur_hash?: string | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          origin_type?: Database['public']['Enums']['origin_type'];
          parent_asset_id?: string | null;
          source_creator_name?: string | null;
          source_platform?: string | null;
          source_url?: string | null;
          status?: Database['public']['Enums']['content_status'];
          storage_path: string;
          updated_at?: string;
          user_id: string;
          verification_level?: Database['public']['Enums']['verification_level'];
          width?: number | null;
        };
        Update: {
          ai_tool?: string | null;
          blur_hash?: string | null;
          created_at?: string;
          height?: number | null;
          id?: string;
          origin_type?: Database['public']['Enums']['origin_type'];
          parent_asset_id?: string | null;
          source_creator_name?: string | null;
          source_platform?: string | null;
          source_url?: string | null;
          status?: Database['public']['Enums']['content_status'];
          storage_path?: string;
          updated_at?: string;
          user_id?: string;
          verification_level?: Database['public']['Enums']['verification_level'];
          width?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: 'visual_assets_parent_asset_id_fkey';
            columns: ['parent_asset_id'];
            isOneToOne: false;
            referencedRelation: 'visual_assets';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'visual_assets_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: false;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
      world_settings: {
        Row: {
          accent_color: string | null;
          background_color: string | null;
          body_type_key: string;
          cover_piece_id: string | null;
          display_type_key: string;
          opening_capsule_id: string | null;
          text_color: string | null;
          theme_key: string;
          transition_style: string;
          updated_at: string;
          user_id: string;
        };
        Insert: {
          accent_color?: string | null;
          background_color?: string | null;
          body_type_key?: string;
          cover_piece_id?: string | null;
          display_type_key?: string;
          opening_capsule_id?: string | null;
          text_color?: string | null;
          theme_key?: string;
          transition_style?: string;
          updated_at?: string;
          user_id: string;
        };
        Update: {
          accent_color?: string | null;
          background_color?: string | null;
          body_type_key?: string;
          cover_piece_id?: string | null;
          display_type_key?: string;
          opening_capsule_id?: string | null;
          text_color?: string | null;
          theme_key?: string;
          transition_style?: string;
          updated_at?: string;
          user_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'world_settings_cover_piece_id_fkey';
            columns: ['cover_piece_id'];
            isOneToOne: false;
            referencedRelation: 'pieces';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'world_settings_opening_capsule_id_fkey';
            columns: ['opening_capsule_id'];
            isOneToOne: false;
            referencedRelation: 'capsules';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'world_settings_user_id_fkey';
            columns: ['user_id'];
            isOneToOne: true;
            referencedRelation: 'profiles';
            referencedColumns: ['id'];
          },
        ];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      asset_is_orphaned: { Args: { p_asset: string }; Returns: boolean };
      capsule_is_public: { Args: { capsule: string }; Returns: boolean };
      account_media_batch: {
        Args: { p_owner: string };
        Returns: { name: string }[];
      };
      claim_media_cleanup_jobs: {
        Args: { p_lease_timeout?: string; p_limit?: number };
        Returns: {
          asset_id: string | null;
          attempts: number;
          claimed_at: string | null;
          completed_at: string | null;
          created_at: string;
          id: string;
          last_error: string | null;
          owner_id: string | null;
          piece_id: string | null;
          state: string;
          storage_path: string | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'media_cleanup_jobs';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      composed_asset_is_public: { Args: { asset: string }; Returns: boolean };
      create_draft_capsule: {
        Args: { p_slug: string; p_title: string };
        Returns: string;
      };
      create_image_piece: {
        Args: { p_asset_id: string; p_default_alt_text?: string };
        Returns: string;
      };
      discover_worlds: {
        Args: {
          p_cursor_published_at?: string;
          p_cursor_rank_position?: number;
          p_cursor_world_id?: string;
          p_limit?: number;
          p_strand?: string;
        };
        Returns: {
          avatar_path: string;
          capsule_id: string;
          capsule_slug: string;
          capsule_title: string;
          cover_storage_path: string;
          display_name: string;
          manifesto: string;
          published_at: string;
          rank_position: number;
          reason: string;
          theme_key: string;
          username: string;
          world_id: string;
          world_title: string;
        }[];
      };
      is_admin: { Args: never; Returns: boolean };
      list_import_orphans: {
        Args: { p_limit?: number };
        Returns: {
          ai_tool: string | null;
          blur_hash: string | null;
          created_at: string;
          height: number | null;
          id: string;
          origin_type: Database['public']['Enums']['origin_type'];
          parent_asset_id: string | null;
          source_creator_name: string | null;
          source_platform: string | null;
          source_url: string | null;
          status: Database['public']['Enums']['content_status'];
          storage_path: string;
          updated_at: string;
          user_id: string;
          verification_level: Database['public']['Enums']['verification_level'];
          width: number | null;
        }[];
        SetofOptions: {
          from: '*';
          to: 'visual_assets';
          isOneToOne: false;
          isSetofReturn: true;
        };
      };
      owns_asset: { Args: { asset: string }; Returns: boolean };
      owns_capsule: { Args: { capsule: string }; Returns: boolean };
      owns_draft_revision: { Args: { revision: string }; Returns: boolean };
      owns_piece: { Args: { piece: string }; Returns: boolean };
      owns_revision: { Args: { revision: string }; Returns: boolean };
      piece_publicly_placed: { Args: { piece: string }; Returns: boolean };
      publish_capsule: { Args: { p_capsule_id: string }; Returns: Json };
      update_piece_provenance: { Args: { p_patch: Json; p_piece_id: string }; Returns: Json };
      published_revision_is_public: {
        Args: { revision: string };
        Returns: boolean;
      };
      save_capsule_draft: {
        Args: {
          p_blocks: Json;
          p_capsule_id: string;
          p_cover_piece_id: string | null;
          p_deck: string | null;
          p_theme_key: string;
          p_title: string;
        };
        Returns: string;
      };
      save_capsule_presentations: { Args: { p_presentations: Json }; Returns: undefined };
      save_world_settings: {
        Args: {
          p_accent_color: string | null;
          p_background_color: string | null;
          p_body_type_key: string;
          p_cover_piece_id: string | null;
          p_display_type_key: string;
          p_manifesto: string | null;
          p_opening_capsule_id: string | null;
          p_text_color: string | null;
          p_theme_key: string;
          p_transition_style: string;
          p_world_title: string | null;
        };
        Returns: undefined;
      };
      reorder_profile_capsules: {
        Args: { p_capsule_ids: string[] };
        Returns: undefined;
      };
      search_public_catalog: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          avatar_path: string | null;
          capsule_id: string | null;
          capsule_slug: string | null;
          capsule_title: string | null;
          display_name: string | null;
          manifesto: string | null;
          published_at: string | null;
          result_type: string;
          username: string;
          world_id: string;
          world_title: string;
        }[];
      };
      search_public_worlds: {
        Args: { p_limit?: number; p_query: string };
        Returns: {
          avatar_path: string;
          display_name: string;
          manifesto: string;
          username: string;
          world_id: string;
          world_title: string;
        }[];
      };
      set_current_draft_revision: {
        Args: { p_capsule_id: string; p_revision_id: string };
        Returns: undefined;
      };
      unpublish_capsule: { Args: { p_capsule_id: string }; Returns: undefined };
      unpublish_world: { Args: never; Returns: undefined };
      username_available: { Args: { candidate: string }; Returns: boolean };
      world_recognition: {
        Args: { p_limit?: number };
        Returns: {
          actor_username: string;
          capsule_id: string;
          capsule_title: string;
          event_type: string;
          occurred_at: string;
        }[];
      };
    };
    Enums: {
      content_status: 'active' | 'under_review' | 'removed';
      content_visibility: 'public' | 'private';
      origin_type: 'original' | 'curated' | 'remix' | 'ai_generated' | 'unknown';
      report_status: 'open' | 'reviewed' | 'actioned' | 'dismissed';
      report_target_type: 'user' | 'capsule' | 'piece';
      verification_level:
        'self_labeled' | 'metadata_present' | 'captured_in_app' | 'credential_verified' | 'admin_verified';
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    keyof (DefaultSchema['Tables'] & DefaultSchema['Views']) | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  graphql_public: {
    Enums: {},
  },
  public: {
    Enums: {
      content_status: ['active', 'under_review', 'removed'],
      content_visibility: ['public', 'private'],
      origin_type: ['original', 'curated', 'remix', 'ai_generated', 'unknown'],
      report_status: ['open', 'reviewed', 'actioned', 'dismissed'],
      report_target_type: ['user', 'capsule', 'piece'],
      verification_level: [
        'self_labeled',
        'metadata_present',
        'captured_in_app',
        'credential_verified',
        'admin_verified',
      ],
    },
  },
} as const;

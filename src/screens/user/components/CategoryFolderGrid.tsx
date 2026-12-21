import React from 'react';
import {
  Dimensions,
  Image,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { ArrowRightIcon } from '../../../components/SvgIcons';
import { theme } from '../../../theme/tokens';

const { width: SCREEN_W } = Dimensions.get('window');
const GRID_GAP = 12;
const FOLDER_CARD_W = Math.floor((SCREEN_W - 40 - GRID_GAP * 2) / 3);
const FOLDER_PADDING = 8;
const MINI_GAP = 5;
const MINI_CELL_SIZE = Math.floor((FOLDER_CARD_W - FOLDER_PADDING * 2 - MINI_GAP) / 2);

export interface CategoryFolder {
  name: string;
  items: any[];
  thumbnails: string[];
}

type Props = {
  folders: CategoryFolder[];
  totalCategoryCount: number;
  onSelectCategory: (folder: CategoryFolder) => void;
  onSeeAll: () => void;
};

export function CategoryFolderCard({
  folder,
  onPress,
}: {
  folder: CategoryFolder;
  onPress: () => void;
}) {
  const renderMiniCell = (thumb: string | undefined, key: number) => (
    <View key={key} style={s.miniCell}>
      {thumb ? (
        <Image source={{ uri: thumb }} style={s.miniImg} resizeMode="cover" />
      ) : (
        <View style={s.miniFallback}>
          <Text style={s.miniFallbackEmoji}>🍽️</Text>
        </View>
      )}
    </View>
  );

  return (
    <TouchableOpacity style={s.folderItemWrap} onPress={onPress} activeOpacity={0.85}>
      <View style={s.folderCard}>
        <View style={s.miniRow}>
          {renderMiniCell(folder.thumbnails[0], 0)}
          {renderMiniCell(folder.thumbnails[1], 1)}
        </View>
        <View style={s.miniRow}>
          {renderMiniCell(folder.thumbnails[2], 2)}
          {renderMiniCell(folder.thumbnails[3], 3)}
        </View>
      </View>
      <Text style={s.folderLabel} numberOfLines={1}>
        {folder.name}
      </Text>
    </TouchableOpacity>
  );
}

export function CategoryFolderGrid({
  folders,
  totalCategoryCount,
  onSelectCategory,
  onSeeAll,
}: Props) {
  if (folders.length === 0) return null;

  const visibleFolders = folders.slice(0, 6);

  return (
    <View style={s.section}>
      <View style={s.sectionHeader}>
        <View style={s.headerTextCol}>
          <Text style={s.sectionTitle}>Explore Categories</Text>
          <Text style={s.sectionSubtitle}>Tap any folder to browse dishes</Text>
        </View>
        <TouchableOpacity style={s.seeAllBtn} onPress={onSeeAll} activeOpacity={0.75}>
          <Text style={s.seeAllText}>See All ({totalCategoryCount})</Text>
          <ArrowRightIcon size={14} color={theme.colors.brandPrimary} />
        </TouchableOpacity>
      </View>

      <View style={s.grid}>
        {visibleFolders.map((folder, idx) => (
          <CategoryFolderCard
            key={`${folder.name}-${idx}`}
            folder={folder}
            onPress={() => onSelectCategory(folder)}
          />
        ))}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  section: {
    marginTop: 20,
    paddingHorizontal: 20,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
    marginBottom: 14,
  },
  headerTextCol: {
    flex: 1,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '900',
    color: theme.colors.ink900,
    letterSpacing: -0.2,
  },
  sectionSubtitle: {
    fontSize: 11,
    fontWeight: '500',
    color: theme.colors.ink500,
    marginTop: 2,
  },
  seeAllBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: theme.colors.brandPrimarySoft,
    borderWidth: 1,
    borderColor: theme.colors.brandRedBorder,
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 999,
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '800',
    color: theme.colors.brandPrimary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 14,
  },
  folderItemWrap: {
    width: FOLDER_CARD_W,
    alignItems: 'center',
  },
  folderCard: {
    width: FOLDER_CARD_W,
    height: FOLDER_CARD_W,
    backgroundColor: theme.colors.brandCard,
    borderRadius: 18,
    padding: FOLDER_PADDING,
    borderWidth: 1,
    borderColor: theme.colors.lineLight,
    elevation: 2,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  miniRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: MINI_GAP,
  },
  miniCell: {
    width: MINI_CELL_SIZE,
    height: MINI_CELL_SIZE,
    borderRadius: 8,
    overflow: 'hidden',
    backgroundColor: theme.colors.brandCanvasDark,
  },
  miniImg: {
    width: '100%',
    height: '100%',
  },
  miniFallback: {
    width: '100%',
    height: '100%',
    backgroundColor: theme.colors.brandPrimarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniFallbackEmoji: {
    fontSize: 16,
  },
  folderLabel: {
    marginTop: 7,
    fontSize: 12,
    fontWeight: '700',
    color: theme.colors.ink900,
    textAlign: 'center',
    width: '100%',
  },
});

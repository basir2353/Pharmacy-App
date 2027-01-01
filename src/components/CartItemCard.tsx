import Ionicons from 'react-native-vector-icons/Ionicons';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatMoney } from '../lib/format';
import { colors, radii, shadows, spacing } from '../theme';
import type { Product } from '../types';
import { ProductVisual } from './ProductVisual';
import { QuantityStepper } from './QuantityStepper';

type Props = {
  product: Product;
  quantity: number;
  selected: boolean;
  onToggleSelected: () => void;
  onChangeQuantity: (qty: number) => void;
};

export function CartItemCard({
  product,
  quantity,
  selected,
  onToggleSelected,
  onChangeQuantity,
}: Props) {
  return (
    <View style={[styles.card, shadows.soft, !selected && styles.cardUnselected]}>
      <Pressable
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={`${selected ? 'Deselect' : 'Select'} ${product.name}`}
        hitSlop={8}
        onPress={onToggleSelected}
        style={styles.checkbox}
      >
        <Ionicons
          name={selected ? 'checkbox' : 'square-outline'}
          size={24}
          color={selected ? colors.primary : colors.textMuted}
        />
      </Pressable>
      <ProductVisual product={product} compact style={styles.thumb} />
      <View style={styles.info}>
        <Text style={styles.name}>{product.name}</Text>
        <Text style={styles.meta}>{product.unitLabel}</Text>
        {product.storeName ? <Text style={styles.store}>{product.storeName}</Text> : null}
        <View style={styles.bottom}>
          <Text style={styles.price}>{formatMoney(product.price * quantity)}</Text>
          <QuantityStepper value={quantity} onChange={onChangeQuantity} min={0} />
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.glassStrong,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 12,
    marginBottom: 0,
    gap: 10,
    minHeight: 112,
  },
  cardUnselected: {
    opacity: 0.72,
  },
  checkbox: {
    width: 28,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumb: {
    width: 76,
    minHeight: 84,
    borderRadius: 14,
    overflow: 'hidden',
  },
  info: {
    flex: 1,
    justifyContent: 'space-between',
  },
  name: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '800',
    color: colors.text,
  },
  meta: {
    marginTop: 2,
    fontSize: 13,
    color: colors.textSecondary,
  },
  store: {
    marginTop: 4,
    fontSize: 12,
    fontWeight: '600',
    color: colors.accentDark,
  },
  bottom: {
    marginTop: spacing.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  price: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.primary,
  },
});

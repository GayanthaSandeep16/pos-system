export function getMarginSummary(price: number, cost: number) {
  if (price <= 0) {
    return {
      percentage: 0,
      tone: 'red' as const,
      message: 'Price must be above zero to calculate margin.'
    };
  }

  const percentage = ((price - cost) / price) * 100;

  if (price <= cost) {
    return {
      percentage,
      tone: 'red' as const,
      message: 'Price is at or below cost.'
    };
  }

  if (percentage < 15) {
    return {
      percentage,
      tone: 'amber' as const,
      message: 'Margin is getting tight.'
    };
  }

  return {
    percentage,
    tone: 'emerald' as const,
    message: 'Margin looks healthy.'
  };
}

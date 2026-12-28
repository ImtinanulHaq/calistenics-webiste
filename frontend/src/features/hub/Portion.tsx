import { useState } from 'react'
import foods from './foods.json'
import type { Values } from './model'

// USDA SR Legacy, per 100 g of the edible portion. Keep the FDC ID with each entry.
export function portion(values: Values, id: string, grams: number) {
  const food = foods.find((f) => f.id === id)
  if (!food || !Number.isFinite(grams) || grams <= 0 || grams > 5000) return values
  const next = {
    ...values,
    foods: [values.foods, grams + ' g ' + food.name].filter(Boolean).join('\n'),
  }
  for (const key of ['calories', 'protein', 'fat', 'carbs'] as const) {
    Reflect.set(
      next,
      key,
      Number(
        (Number(Reflect.get(values, key) || 0) + (Reflect.get(food, key) * grams) / 100).toFixed(2),
      ),
    )
  }
  return next
}
export function Portion({ values, change }: { values: Values; change: (v: Values) => void }) {
  const [id, pick] = useState(''),
    [grams, weigh] = useState('')
  return (
    <details>
      <summary>Estimate portions from food library</summary>
      <p>
        USDA FoodData Central · SR Legacy. Use edible weight as prepared below. Oils and recipes
        vary. Each addition increases the editable meal totals.
      </p>
      <label>
        Food
        <select value={id} onChange={(e) => pick(e.target.value)}>
          <option value="">Choose food</option>
          {foods.map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Grams
        <input
          type="number"
          step="any"
          min="0"
          max="5000"
          value={grams}
          onChange={(e) => weigh(e.target.value)}
        />
      </label>
      <button
        type="button"
        disabled={!id || !(+grams > 0 && +grams <= 5000)}
        onClick={() => {
          change(portion(values, id, +grams))
          weigh('')
        }}
      >
        Add portion
      </button>
    </details>
  )
}

// Copy of the shapes in backend/app/models.py. Change both together, through the lead.

export type Answer = 'yes' | 'no' | 'if' | 'none'
export type Diet = 'nonveg' | 'veg' | 'jain'
export type Hunger = 'small' | 'normal' | 'large'
export type Status = 'in' | 'waiting' | 'out' | 'no_reply'

export interface Dish {
  id: string
  name: string
  price_rupees: number
  portions_quarters: number
  diet: Diet
}

export interface PersonView {
  id: string
  name: string
  claimed: boolean
  answer: Answer
  needs_people: string[]
  needs_total: number
  diet: Diet
  hunger: Hunger
  liked: string[]
  avoided: string[]
  status: Status
  reason: string
}

export interface Portion {
  dish_id: string
  quarters: number
}

export interface OrderPlan {
  status: 'ok' | 'over_budget' | 'no_dish' | 'timeout' | 'nobody'
  reason: string
  lines: { dish_id: string; name: string; count: number; cost_paise: number }[]
  shares: {
    person_id: string
    name: string
    portions: Portion[]
    total_quarters: number
    liked_share: number | null
  }[]
  leftovers: Portion[]
  leftover_quarters: number
  subtotal_paise: number
  tax_paise: number
  fee_paise: number
  total_paise: number
  lowest_liked_share: number | null
  minimum_paise: number | null
  people_without_dish: string[]
}

export interface EventView {
  id: string
  title: string
  host_name: string
  host_is_treating: boolean
  when: string
  place: string
  note: string
  budget_rupees: number
  tax_percent: number
  fee_rupees: number
  menu: Dish[]
  locked: boolean
  is_sample: boolean
  headcount: number
  people: PersonView[]
  plan: OrderPlan | null
  plan_confirmed: boolean
}

export interface EventIn {
  title: string
  host_name: string
  host_is_treating: boolean
  when: string
  place: string
  note: string
  names: string[]
  budget_rupees: number
  tax_percent: number
  fee_rupees: number
  menu: Dish[]
  share_menu?: boolean
}

export interface EventPatch {
  budget_rupees?: number
  tax_percent?: number
  fee_rupees?: number
  menu?: Dish[]
  locked?: boolean
  plan_confirmed?: true
  free_person?: string
}

export interface AnswerIn {
  answer: 'yes' | 'no' | 'if'
  needs_people: string[]
  needs_total: number
  diet: Diet
  hunger: Hunger
  liked: string[]
  avoided: string[]
  food_note: string
}

export interface Created {
  event_id: string
  organiser_token: string
}

export interface DemoCreated extends Created {
  unlock_person_id: string
}

export interface Joined {
  person_id: string
  edit_token: string
}

export interface NoteReading {
  hunger: Hunger | null
  liked: string[]
  avoided: string[]
  used_ai: boolean
  message: string
}

export interface PlaceFound {
  name: string
  address: string
  place: string
}

export interface MenuDish {
  name: string
  price_rupees: number
  diet: Diet | null
  portions_quarters: number
}

export interface MenuFound {
  place: string
  dishes: MenuDish[]
  source: 'link' | 'photo' | 'organiser'
  saved_on: string
  url: string
}

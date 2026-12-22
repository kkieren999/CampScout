import type {Camp} from './data'

export type Item = {id:string, label:string, group:string, packed:boolean}

export function starterItems(camps:readonly Camp[]):Item[] {
  const tags = new Set(camps.flatMap(camp=>[...camp.access, ...camp.facilities]))
  const items:Item[] = []
  function add(group:string, id:string, label:string) {
    items.push({group, id, label, packed:false})
  }

  add('Essentials', 'permits', 'Booking confirmation and permits')
  add('Essentials', 'maps', 'Offline park maps')
  add('Essentials', 'water', 'Drinking water and refill bottles')
  add('Essentials', 'meals', 'Food and cooking supplies')
  add('Essentials', 'kit', 'First aid kit and personal medication')

  add('Around camp', 'shelter', 'Shelter and bedding')
  add('Around camp', 'torch', 'Head torch and spare batteries')
  add('Around camp', 'sun', 'Hat, sunscreen and insect repellent')
  add('Around camp', 'waste', 'Rubbish bags')

  // These are suggestions based on listed activities across the whole route.
  if (tags.has('access-boat') || tags.has('access-canoe-kayak')) {
    add('For this trip', 'dry-bag', 'Dry bags for water crossings')
  }
  if (tags.has('access-walk-in') || tags.has('walking')) {
    add('For this trip', 'walking', 'Walking shoes and daypack')
  }
  if (tags.has('swimming')) add('For this trip', 'swim', 'Swimmers and towel')
  if (tags.has('dogs')) add('For this trip', 'dog', 'Dog lead and bowl, if bringing a dog')
  if (tags.has('mountain-biking') || tags.has('access-bicycle')) {
    add('For this trip', 'bike', 'Helmet and bike repair kit, if riding')
  }
  return items
}

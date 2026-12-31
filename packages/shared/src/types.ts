import type { z } from 'zod'

import type * as schemas from './schemas/index.ts'

type Schemas = typeof schemas

type Of<Name extends keyof Schemas> = Schemas[Name] extends z.ZodType ? z.output<Schemas[Name]> : never

export type ActingFor = Of<'ActingForSchema'>
export type AndroidApp = Of<'AndroidAppSchema'>
export type AppOptions = Of<'AppOptionsSchema'>
export type AskingApp = Of<'AskingAppSchema'>
export type Author = Of<'AuthorSchema'>
export type Bought = Of<'BoughtSchema'>
export type Change = Of<'ChangeSchema'>
export type ChangeKind = Change['kind']
export type ChangeStamp = Of<'ChangeStampSchema'>
export type Changelog = Of<'ChangelogSchema'>
export type Changes = Of<'ChangesSchema'>
export type Comment = Of<'CommentSchema'>
export type Compared = Of<'ComparedSchema'>
export type Comparison = Of<'ComparisonSchema'>
export type ConnectedApp = Of<'ConnectedAppSchema'>
export type ConnectAnswer = Of<'ConnectAnswerSchema'>
export type ConnectBack = Of<'ConnectBackSchema'>
export type ConnectDecision = Of<'ConnectDecisionSchema'>
export type Deed = Of<'DeedSchema'>
export type Household = Of<'HouseholdSchema'>
export type HouseholdRole = Of<'HouseholdRoleSchema'>
export type HouseholdSummary = Of<'HouseholdSummarySchema'>
export type IcaLink = Of<'IcaLinkSchema'>
export type IcaLinkState = Of<'IcaLinkStateSchema'>
export type IcaList = Of<'IcaListSchema'>
export type IcaStatus = Of<'IcaStatusSchema'>
export type IcaUnknown = Of<'IcaUnknownSchema'>
export type Ingredient = Of<'IngredientSchema'>
export type Invite = Of<'InviteSchema'>
export type InviteOffer = Of<'InviteOfferSchema'>
export type InviteTarget = Of<'InviteTargetSchema'>
export type Item = Of<'ItemSchema'>
export type ItemPart = Of<'ItemPartSchema'>
export type Kept = Of<'KeptSchema'>
export type Label = Of<'LabelSchema'>
export type LangName = Of<'LangNameSchema'>
export type FormerName = Of<'FormerNameSchema'>
export type ListChoice = Of<'ListChoiceSchema'>
export type ListPresence = Of<'ListPresenceSchema'>
export type ListSort = Of<'ListSortSchema'>
export type ListSummary = Of<'ListSummarySchema'>
export type Me = Of<'MeSchema'>
export type Measures = Of<'MeasuresSchema'>
export type Member = Of<'MemberSchema'>
export type NewItem = Of<'NewItemSchema'>
export type NewStock = Of<'NewStockSchema'>
export type NewThing = Of<'NewThingSchema'>
export type Notice = Of<'NoticeSchema'>
export type Pantry = Of<'PantrySchema'>
export type Person = Of<'PersonSchema'>
export type Picked = Of<'PickedSchema'>
export type PictureChoice = Of<'PictureChoiceSchema'>
export type Place = Of<'PlaceSchema'>
export type PutAway = Of<'PutAwaySchema'>
export type Quantity = Of<'QuantitySchema'>
export type Recipe = Of<'RecipeSchema'>
export type RecipeSource = Of<'RecipeSourceSchema'>
export type RecipeSummary = Of<'RecipeSummarySchema'>
export type Refusal = Of<'RefusalSchema'>
export type Release = Of<'ReleaseSchema'>
export type Removal = Of<'RemovalSchema'>
export type Reach = Of<'ReachSchema'>
export type Section = Of<'SectionSchema'>
export type ServerRole = Of<'ServerRoleSchema'>
export type ServerSettings = Of<'ServerSettingsSchema'>
export type WhoCanJoin = Of<'WhoCanJoinSchema'>
export type ShoppingList = Of<'ShoppingListSchema'>
export type Stock = Of<'StockSchema'>
export type StockAdded = Of<'StockAddedSchema'>
export type StockLevel = Of<'StockLevelSchema'>
export type StreamHello = Of<'StreamHelloSchema'>
export type StreamHere = Of<'StreamHereSchema'>
export type StreamSeen = Of<'StreamSeenSchema'>
export type Suggestion = Of<'SuggestionSchema'>
export type Thing = Of<'ThingSchema'>
export type ThingDetail = Of<'ThingDetailSchema'>
export type Tick = Of<'TickSchema'>
export type Touch = Of<'TouchSchema'>
export type User = Of<'UserSchema'>
export type VersionInfo = Of<'VersionInfoSchema'>
export type Written = Of<'WrittenSchema'>

export interface StreamEvents {
  hello: StreamHello
  change: Change
  here: StreamHere
  seen: StreamSeen
  start_over: StreamSeen
}

export type { InputOf, OperationName, Operations, OutputOf, ReadInputOf } from './operations/index.ts'

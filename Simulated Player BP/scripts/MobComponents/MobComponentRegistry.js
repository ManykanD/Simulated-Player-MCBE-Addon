import MovementComponent from './Components/MovementComponent.js';
import HealthComponent from './Components/HealthComponent.js';
import CollisionComponent from './Components/CollisionComponent.js';
import DejectionComponent from './Components/DejectionComponent.js';
import BlockBreakerComponent from './Components/BlockBreakerComponent.js';
import ChestOpenerComponent from './Components/ChestOpenerComponent.js';
import WaypointComponent from './Components/WaypointComponent.js';
import PlayerTooltipComponent from './Components/PlayerTooltipComponent.js';
import WatermarkComponent from './Components/WatermarkComponent.js';
import XPHopperComponent from './Components/XPHopperComponent.js';
import VirtualInventoryComponent from '../inventory/VirtualInventoryComponent.js';
import VirtualEquipmentComponent from '../inventory/VirtualEquipmentComponent.js';
import VirtualHotbarComponent from '../inventory/VirtualHotbarComponent.js';
import { GroupComponent } from './Components/GroupComponent.js';
import BigBrainComponent from '../PlayerBrain/BigBrainComponent.js';
import HomeMarkerComponent from '../homes/HomeMarkerComponent.js';

// Registry migrated from AI Players, narrowed to systems that can run on simulated:aip.
export const MobComponents = {
  MovementComponent, HealthComponent, CollisionComponent, DejectionComponent,
  BlockBreakerComponent, ChestOpenerComponent, WaypointComponent,
  PlayerTooltipComponent, WatermarkComponent, XPHopperComponent,
  VirtualInventoryComponent, VirtualEquipmentComponent, VirtualHotbarComponent,
  GroupComponent,
  BigBrainComponent,
  HomeMarkerComponent,
};
export default MobComponents;

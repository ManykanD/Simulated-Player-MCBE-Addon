import MovementComponent from './components/MovementComponent.js';
import HealthComponent from './components/HealthComponent.js';
import CollisionComponent from './components/CollisionComponent.js';
import DejectionComponent from './components/DejectionComponent.js';
import BlockBreakerComponent from './components/BlockBreakerComponent.js';
import ChestOpenerComponent from './components/ChestOpenerComponent.js';
import WaypointComponent from './components/WaypointComponent.js';
import PlayerTooltipComponent from './components/PlayerTooltipComponent.js';
import WatermarkComponent from './components/WatermarkComponent.js';
import XPHopperComponent from './components/XPHopperComponent.js';
import VirtualInventoryComponent from '../inventory/VirtualInventoryComponent.js';
import VirtualEquipmentComponent from '../inventory/VirtualEquipmentComponent.js';
import VirtualHotbarComponent from '../inventory/VirtualHotbarComponent.js';
import { GroupComponent } from './components/GroupComponent.js';
import BigBrainComponent from '../player-brain/BigBrainComponent.js';
import HomeMarkerComponent from '../homes/HomeMarkerComponent.js';
import FeatureReacherEmitterComponent from '../feature-cache/feature-reacher/FeatureReacherEmitterComponent.js';

// Registry migrated from AI Players, narrowed to systems that can run on spui:aip.
export const MobComponents = {
  MovementComponent, HealthComponent, CollisionComponent, DejectionComponent,
  BlockBreakerComponent, ChestOpenerComponent, WaypointComponent,
  PlayerTooltipComponent, WatermarkComponent, XPHopperComponent,
  VirtualInventoryComponent, VirtualEquipmentComponent, VirtualHotbarComponent,
  GroupComponent,
  BigBrainComponent,
  HomeMarkerComponent,
  FeatureReacherEmitterComponent,
};
export default MobComponents;

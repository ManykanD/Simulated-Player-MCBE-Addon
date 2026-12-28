import { Direction, StructureRotation } from "@minecraft/server";
import V2 from "../helpers/vectors/V2.js";
import V3 from "../helpers/vectors/V3.js";
class DirectionUtil {
    static getAxis(direction) {
        if (direction === Direction.North || direction === Direction.South) return "z";
        if (direction === Direction.East || direction === Direction.West) return "x";
        if (direction === Direction.Up || direction === Direction.Down) return "y";
        throw new Error("Invalid direction");
    }
    static getOrthogonalDirections(direction, plane = "xz") {
        if (plane === "xz") {
            if (direction === Direction.North || direction === Direction.South) return {
                positive: Direction.East,
                negative: Direction.West
            };
            return {
                positive: Direction.North,
                negative: Direction.South
            };
        }
        if (plane === "xy") {
            if (direction === Direction.East || direction === Direction.West) return {
                positive: Direction.Up,
                negative: Direction.Down
            };
            return {
                positive: Direction.East,
                negative: Direction.West
            };
        }
        if (plane === "yz") {
            if (direction === Direction.Up || direction === Direction.Down) return {
                positive: Direction.North,
                negative: Direction.South
            };
            return {
                positive: Direction.Up,
                negative: Direction.Down
            };
        }
        throw new Error("Invalid plane");
    }
    static getOppositeDirection(direction) {
        if (direction === Direction.North) return Direction.South;
        if (direction === Direction.South) return Direction.North;
        if (direction === Direction.East) return Direction.West;
        if (direction === Direction.West) return Direction.East;
        if (direction === Direction.Up) return Direction.Down;
        if (direction === Direction.Down) return Direction.Up;
        throw new Error("Invalid direction");
    }
    static getCardinalDirectionFromRotation(rotation) {
        const angle = rotation.y;
        if (angle >= -45 && angle < 45) return Direction.South;
        if (angle >= 45 && angle < 135) return Direction.West;
        if (angle >= 135 || angle < -135) return Direction.North;
        if (angle >= -135 && angle < -45) return Direction.East;
        throw new Error("Invalid angle");
    }
    static getFloorLocation(location) {
        return new V3(Math.floor(location.x), Math.floor(location.y), Math.floor(location.z));
    }
    static toEnum(direction) {
        const directionLower = direction.toLowerCase();
        if (directionLower === "north") return Direction.North;
        if (directionLower === "south") return Direction.South;
        if (directionLower === "east") return Direction.East;
        if (directionLower === "west") return Direction.West;
        if (directionLower === "up") return Direction.Up;
        if (directionLower === "down") return Direction.Down;
        throw new Error("Invalid direction");
    }
    static getDirectionAlongAxis(directionA, directionB, along) {
        if (along === "x") return directionA === Direction.East || directionB === Direction.East ? Direction.East : Direction.West;
        if (along === "y") return directionA === Direction.Up || directionB === Direction.Up ? Direction.Up : Direction.Down;
        if (along === "z") return directionA === Direction.North || directionB === Direction.North ? Direction.North : Direction.South;
        throw new Error("Invalid axis");
    }
    static getBlockFaceNormal(location, interactData) {
        const flooredLocation = DirectionUtil.getFloorLocation(location);
        const normal = V3.fromDirection(interactData.direction);
        const halfNormal = normal.clone().divide(16 / 5);
        const worldLocation = new V3(flooredLocation).add(interactData.location);
        const normalLocation = worldLocation.clone().add(halfNormal);
        const flooredNormalLocation = DirectionUtil.getFloorLocation(normalLocation);
        const centerNormalLocation = new V3(flooredNormalLocation).add(new V3(0.5, 0.5, 0.5));
        return centerNormalLocation;
    }
    static getStructureRotation(direction) {
        if (direction === Direction.North.toLowerCase()) return StructureRotation.None;
        if (direction === Direction.East.toLowerCase()) return StructureRotation.Rotate90;
        if (direction === Direction.South.toLowerCase()) return StructureRotation.Rotate180;
        if (direction === Direction.West.toLowerCase()) return StructureRotation.Rotate270;
        return StructureRotation.None;
    }
}
DirectionUtil.cardinalDirections = [
    new V2(0, -1),
    new V2(0, 1),
    new V2(1, 0),
    new V2(-1, 0)
];
DirectionUtil.rotationDegreeMap = {
    north: 180,
    south: 0,
    east: 270,
    west: 90
};
DirectionUtil.directionMap = {
    north: Direction.North,
    south: Direction.South,
    east: Direction.East,
    west: Direction.West
};
DirectionUtil.bedDirectionMap = {
    0: Direction.South,
    2: Direction.North,
    3: Direction.East,
    1: Direction.West
};
DirectionUtil.isEqual = (a, b)=>a.toLowerCase() === b.toLowerCase();
DirectionUtil.toState = (direction)=>direction.toLowerCase();
export { DirectionUtil as default };

//# sourceMappingURL=data:application/json;base64,eyJ2ZXJzaW9uIjozLCJzb3VyY2VzIjpbIkRpcmVjdGlvblV0aWwudHMiXSwic291cmNlc0NvbnRlbnQiOlsiaW1wb3J0IHsgRGlyZWN0aW9uLCBTdHJ1Y3R1cmVSb3RhdGlvbiwgVmVjdG9yMiwgVmVjdG9yMyB9IGZyb20gXCJAbWluZWNyYWZ0L3NlcnZlclwiO1xyXG5pbXBvcnQgVjIgZnJvbSBcIkhlbHBlcnMvVmVjdG9ycy9WMlwiO1xyXG5pbXBvcnQgVjMgZnJvbSBcIkhlbHBlcnMvVmVjdG9ycy9WM1wiO1xyXG5pbXBvcnQgeyBBeGlzLCBJbnRlcmFjdERhdGEsIFBsYW5lIH0gZnJvbSBcIlR5cGluZy9UeXBlcy9EaXJlY3Rpb25zXCI7XHJcblxyXG5leHBvcnQgZGVmYXVsdCBjbGFzcyBEaXJlY3Rpb25VdGlsIHtcclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgY2FyZGluYWxEaXJlY3Rpb25zOiByZWFkb25seSBWMltdID0gW25ldyBWMigwLCAtMSksIG5ldyBWMigwLCAxKSwgbmV3IFYyKDEsIDApLCBuZXcgVjIoLTEsIDApXTtcclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IHJvdGF0aW9uRGVncmVlTWFwOiBSZWNvcmQ8c3RyaW5nLCBudW1iZXI+ID0ge1xyXG4gICAgICAgIG5vcnRoOiAxODAsXHJcbiAgICAgICAgc291dGg6IDAsXHJcbiAgICAgICAgZWFzdDogMjcwLFxyXG4gICAgICAgIHdlc3Q6IDkwLFxyXG4gICAgfTtcclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIHJlYWRvbmx5IGRpcmVjdGlvbk1hcDogUmVjb3JkPHN0cmluZywgRGlyZWN0aW9uPiA9IHtcclxuICAgICAgICBub3J0aDogRGlyZWN0aW9uLk5vcnRoLFxyXG4gICAgICAgIHNvdXRoOiBEaXJlY3Rpb24uU291dGgsXHJcbiAgICAgICAgZWFzdDogRGlyZWN0aW9uLkVhc3QsXHJcbiAgICAgICAgd2VzdDogRGlyZWN0aW9uLldlc3QsXHJcbiAgICB9O1xyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgcmVhZG9ubHkgYmVkRGlyZWN0aW9uTWFwOiBSZWNvcmQ8bnVtYmVyLCBEaXJlY3Rpb24+ID0ge1xyXG4gICAgICAgIDA6IERpcmVjdGlvbi5Tb3V0aCxcclxuICAgICAgICAyOiBEaXJlY3Rpb24uTm9ydGgsXHJcbiAgICAgICAgMzogRGlyZWN0aW9uLkVhc3QsXHJcbiAgICAgICAgMTogRGlyZWN0aW9uLldlc3QsXHJcbiAgICB9O1xyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgaXNFcXVhbCA9IChhOiBEaXJlY3Rpb24gfCBzdHJpbmcsIGI6IERpcmVjdGlvbiB8IHN0cmluZyk6IGJvb2xlYW4gPT4gYS50b0xvd2VyQ2FzZSgpID09PSBiLnRvTG93ZXJDYXNlKCk7XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBnZXRBeGlzKGRpcmVjdGlvbjogRGlyZWN0aW9uKTogQXhpcyB7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLk5vcnRoIHx8IGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLlNvdXRoKSByZXR1cm4gXCJ6XCI7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLkVhc3QgfHwgZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uV2VzdCkgcmV0dXJuIFwieFwiO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5VcCB8fCBkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5Eb3duKSByZXR1cm4gXCJ5XCI7XHJcblxyXG4gICAgICAgIHRocm93IG5ldyBFcnJvcihcIkludmFsaWQgZGlyZWN0aW9uXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgZ2V0T3J0aG9nb25hbERpcmVjdGlvbnMoZGlyZWN0aW9uOiBEaXJlY3Rpb24sIHBsYW5lOiBQbGFuZSA9IFwieHpcIik6IHsgcG9zaXRpdmU6IERpcmVjdGlvbjsgbmVnYXRpdmU6IERpcmVjdGlvbiB9IHtcclxuICAgICAgICBpZiAocGxhbmUgPT09IFwieHpcIikge1xyXG4gICAgICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uTm9ydGggfHwgZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uU291dGgpXHJcbiAgICAgICAgICAgICAgICByZXR1cm4geyBwb3NpdGl2ZTogRGlyZWN0aW9uLkVhc3QsIG5lZ2F0aXZlOiBEaXJlY3Rpb24uV2VzdCB9O1xyXG4gICAgICAgICAgICByZXR1cm4geyBwb3NpdGl2ZTogRGlyZWN0aW9uLk5vcnRoLCBuZWdhdGl2ZTogRGlyZWN0aW9uLlNvdXRoIH07XHJcbiAgICAgICAgfVxyXG5cclxuICAgICAgICBpZiAocGxhbmUgPT09IFwieHlcIikge1xyXG4gICAgICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uRWFzdCB8fCBkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5XZXN0KSByZXR1cm4geyBwb3NpdGl2ZTogRGlyZWN0aW9uLlVwLCBuZWdhdGl2ZTogRGlyZWN0aW9uLkRvd24gfTtcclxuICAgICAgICAgICAgcmV0dXJuIHsgcG9zaXRpdmU6IERpcmVjdGlvbi5FYXN0LCBuZWdhdGl2ZTogRGlyZWN0aW9uLldlc3QgfTtcclxuICAgICAgICB9XHJcblxyXG4gICAgICAgIGlmIChwbGFuZSA9PT0gXCJ5elwiKSB7XHJcbiAgICAgICAgICAgIGlmIChkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5VcCB8fCBkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5Eb3duKSByZXR1cm4geyBwb3NpdGl2ZTogRGlyZWN0aW9uLk5vcnRoLCBuZWdhdGl2ZTogRGlyZWN0aW9uLlNvdXRoIH07XHJcbiAgICAgICAgICAgIHJldHVybiB7IHBvc2l0aXZlOiBEaXJlY3Rpb24uVXAsIG5lZ2F0aXZlOiBEaXJlY3Rpb24uRG93biB9O1xyXG4gICAgICAgIH1cclxuXHJcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBwbGFuZVwiKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGdldE9wcG9zaXRlRGlyZWN0aW9uKGRpcmVjdGlvbjogRGlyZWN0aW9uKTogRGlyZWN0aW9uIHtcclxuICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uTm9ydGgpIHJldHVybiBEaXJlY3Rpb24uU291dGg7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLlNvdXRoKSByZXR1cm4gRGlyZWN0aW9uLk5vcnRoO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5FYXN0KSByZXR1cm4gRGlyZWN0aW9uLldlc3Q7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLldlc3QpIHJldHVybiBEaXJlY3Rpb24uRWFzdDtcclxuICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uVXApIHJldHVybiBEaXJlY3Rpb24uRG93bjtcclxuICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uRG93bikgcmV0dXJuIERpcmVjdGlvbi5VcDtcclxuXHJcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBkaXJlY3Rpb25cIik7XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBnZXRDYXJkaW5hbERpcmVjdGlvbkZyb21Sb3RhdGlvbihyb3RhdGlvbjogVmVjdG9yMik6IERpcmVjdGlvbiB7XHJcbiAgICAgICAgY29uc3QgYW5nbGUgPSByb3RhdGlvbi55O1xyXG5cclxuICAgICAgICBpZiAoYW5nbGUgPj0gLTQ1ICYmIGFuZ2xlIDwgNDUpIHJldHVybiBEaXJlY3Rpb24uU291dGg7XHJcbiAgICAgICAgaWYgKGFuZ2xlID49IDQ1ICYmIGFuZ2xlIDwgMTM1KSByZXR1cm4gRGlyZWN0aW9uLldlc3Q7XHJcbiAgICAgICAgaWYgKGFuZ2xlID49IDEzNSB8fCBhbmdsZSA8IC0xMzUpIHJldHVybiBEaXJlY3Rpb24uTm9ydGg7XHJcbiAgICAgICAgaWYgKGFuZ2xlID49IC0xMzUgJiYgYW5nbGUgPCAtNDUpIHJldHVybiBEaXJlY3Rpb24uRWFzdDtcclxuXHJcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBhbmdsZVwiKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGdldEZsb29yTG9jYXRpb24obG9jYXRpb246IFZlY3RvcjMpOiBWZWN0b3IzIHtcclxuICAgICAgICByZXR1cm4gbmV3IFYzKE1hdGguZmxvb3IobG9jYXRpb24ueCksIE1hdGguZmxvb3IobG9jYXRpb24ueSksIE1hdGguZmxvb3IobG9jYXRpb24ueikpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgdG9FbnVtKGRpcmVjdGlvbjogc3RyaW5nKTogRGlyZWN0aW9uIHtcclxuICAgICAgICBjb25zdCBkaXJlY3Rpb25Mb3dlciA9IGRpcmVjdGlvbi50b0xvd2VyQ2FzZSgpO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb25Mb3dlciA9PT0gXCJub3J0aFwiKSByZXR1cm4gRGlyZWN0aW9uLk5vcnRoO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb25Mb3dlciA9PT0gXCJzb3V0aFwiKSByZXR1cm4gRGlyZWN0aW9uLlNvdXRoO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb25Mb3dlciA9PT0gXCJlYXN0XCIpIHJldHVybiBEaXJlY3Rpb24uRWFzdDtcclxuICAgICAgICBpZiAoZGlyZWN0aW9uTG93ZXIgPT09IFwid2VzdFwiKSByZXR1cm4gRGlyZWN0aW9uLldlc3Q7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbkxvd2VyID09PSBcInVwXCIpIHJldHVybiBEaXJlY3Rpb24uVXA7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbkxvd2VyID09PSBcImRvd25cIikgcmV0dXJuIERpcmVjdGlvbi5Eb3duO1xyXG5cclxuICAgICAgICB0aHJvdyBuZXcgRXJyb3IoXCJJbnZhbGlkIGRpcmVjdGlvblwiKTtcclxuICAgIH1cclxuXHJcbiAgICBwdWJsaWMgc3RhdGljIGdldERpcmVjdGlvbkFsb25nQXhpcyhkaXJlY3Rpb25BOiBEaXJlY3Rpb24sIGRpcmVjdGlvbkI6IERpcmVjdGlvbiwgYWxvbmc6IEF4aXMpOiBEaXJlY3Rpb24ge1xyXG4gICAgICAgIGlmIChhbG9uZyA9PT0gXCJ4XCIpIHJldHVybiBkaXJlY3Rpb25BID09PSBEaXJlY3Rpb24uRWFzdCB8fCBkaXJlY3Rpb25CID09PSBEaXJlY3Rpb24uRWFzdCA/IERpcmVjdGlvbi5FYXN0IDogRGlyZWN0aW9uLldlc3Q7XHJcbiAgICAgICAgaWYgKGFsb25nID09PSBcInlcIikgcmV0dXJuIGRpcmVjdGlvbkEgPT09IERpcmVjdGlvbi5VcCB8fCBkaXJlY3Rpb25CID09PSBEaXJlY3Rpb24uVXAgPyBEaXJlY3Rpb24uVXAgOiBEaXJlY3Rpb24uRG93bjtcclxuICAgICAgICBpZiAoYWxvbmcgPT09IFwielwiKSByZXR1cm4gZGlyZWN0aW9uQSA9PT0gRGlyZWN0aW9uLk5vcnRoIHx8IGRpcmVjdGlvbkIgPT09IERpcmVjdGlvbi5Ob3J0aCA/IERpcmVjdGlvbi5Ob3J0aCA6IERpcmVjdGlvbi5Tb3V0aDtcclxuXHJcbiAgICAgICAgdGhyb3cgbmV3IEVycm9yKFwiSW52YWxpZCBheGlzXCIpO1xyXG4gICAgfVxyXG5cclxuICAgIHB1YmxpYyBzdGF0aWMgdG9TdGF0ZSA9IChkaXJlY3Rpb246IERpcmVjdGlvbikgPT4gZGlyZWN0aW9uLnRvTG93ZXJDYXNlKCk7XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBnZXRCbG9ja0ZhY2VOb3JtYWwobG9jYXRpb246IFZlY3RvcjMsIGludGVyYWN0RGF0YTogSW50ZXJhY3REYXRhKTogVmVjdG9yMyB7XHJcbiAgICAgICAgY29uc3QgZmxvb3JlZExvY2F0aW9uID0gRGlyZWN0aW9uVXRpbC5nZXRGbG9vckxvY2F0aW9uKGxvY2F0aW9uKTtcclxuICAgICAgICBjb25zdCBub3JtYWwgPSBWMy5mcm9tRGlyZWN0aW9uKGludGVyYWN0RGF0YS5kaXJlY3Rpb24pO1xyXG5cclxuICAgICAgICBjb25zdCBoYWxmTm9ybWFsID0gbm9ybWFsLmNsb25lKCkuZGl2aWRlKDE2IC8gNSk7XHJcblxyXG4gICAgICAgIGNvbnN0IHdvcmxkTG9jYXRpb24gPSBuZXcgVjMoZmxvb3JlZExvY2F0aW9uKS5hZGQoaW50ZXJhY3REYXRhLmxvY2F0aW9uKTtcclxuICAgICAgICBjb25zdCBub3JtYWxMb2NhdGlvbiA9IHdvcmxkTG9jYXRpb24uY2xvbmUoKS5hZGQoaGFsZk5vcm1hbCk7XHJcblxyXG4gICAgICAgIGNvbnN0IGZsb29yZWROb3JtYWxMb2NhdGlvbiA9IERpcmVjdGlvblV0aWwuZ2V0Rmxvb3JMb2NhdGlvbihub3JtYWxMb2NhdGlvbik7XHJcbiAgICAgICAgY29uc3QgY2VudGVyTm9ybWFsTG9jYXRpb24gPSBuZXcgVjMoZmxvb3JlZE5vcm1hbExvY2F0aW9uKS5hZGQobmV3IFYzKDAuNSwgMC41LCAwLjUpKTtcclxuICAgICAgICByZXR1cm4gY2VudGVyTm9ybWFsTG9jYXRpb247XHJcbiAgICB9XHJcblxyXG4gICAgcHVibGljIHN0YXRpYyBnZXRTdHJ1Y3R1cmVSb3RhdGlvbihkaXJlY3Rpb246IERpcmVjdGlvbiB8IHN0cmluZyk6IFN0cnVjdHVyZVJvdGF0aW9uIHtcclxuICAgICAgICBpZiAoZGlyZWN0aW9uID09PSBEaXJlY3Rpb24uTm9ydGgudG9Mb3dlckNhc2UoKSkgcmV0dXJuIFN0cnVjdHVyZVJvdGF0aW9uLk5vbmU7XHJcbiAgICAgICAgaWYgKGRpcmVjdGlvbiA9PT0gRGlyZWN0aW9uLkVhc3QudG9Mb3dlckNhc2UoKSkgcmV0dXJuIFN0cnVjdHVyZVJvdGF0aW9uLlJvdGF0ZTkwO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5Tb3V0aC50b0xvd2VyQ2FzZSgpKSByZXR1cm4gU3RydWN0dXJlUm90YXRpb24uUm90YXRlMTgwO1xyXG4gICAgICAgIGlmIChkaXJlY3Rpb24gPT09IERpcmVjdGlvbi5XZXN0LnRvTG93ZXJDYXNlKCkpIHJldHVybiBTdHJ1Y3R1cmVSb3RhdGlvbi5Sb3RhdGUyNzA7XHJcbiAgICAgICAgcmV0dXJuIFN0cnVjdHVyZVJvdGF0aW9uLk5vbmU7XHJcbiAgICB9XHJcbn1cclxuIl0sIm5hbWVzIjpbIkRpcmVjdGlvbiIsIlN0cnVjdHVyZVJvdGF0aW9uIiwiVjIiLCJWMyIsIkRpcmVjdGlvblV0aWwiLCJnZXRBeGlzIiwiZGlyZWN0aW9uIiwiTm9ydGgiLCJTb3V0aCIsIkVhc3QiLCJXZXN0IiwiVXAiLCJEb3duIiwiRXJyb3IiLCJnZXRPcnRob2dvbmFsRGlyZWN0aW9ucyIsInBsYW5lIiwicG9zaXRpdmUiLCJuZWdhdGl2ZSIsImdldE9wcG9zaXRlRGlyZWN0aW9uIiwiZ2V0Q2FyZGluYWxEaXJlY3Rpb25Gcm9tUm90YXRpb24iLCJyb3RhdGlvbiIsImFuZ2xlIiwieSIsImdldEZsb29yTG9jYXRpb24iLCJsb2NhdGlvbiIsIk1hdGgiLCJmbG9vciIsIngiLCJ6IiwidG9FbnVtIiwiZGlyZWN0aW9uTG93ZXIiLCJ0b0xvd2VyQ2FzZSIsImdldERpcmVjdGlvbkFsb25nQXhpcyIsImRpcmVjdGlvbkEiLCJkaXJlY3Rpb25CIiwiYWxvbmciLCJnZXRCbG9ja0ZhY2VOb3JtYWwiLCJpbnRlcmFjdERhdGEiLCJmbG9vcmVkTG9jYXRpb24iLCJub3JtYWwiLCJmcm9tRGlyZWN0aW9uIiwiaGFsZk5vcm1hbCIsImNsb25lIiwiZGl2aWRlIiwid29ybGRMb2NhdGlvbiIsImFkZCIsIm5vcm1hbExvY2F0aW9uIiwiZmxvb3JlZE5vcm1hbExvY2F0aW9uIiwiY2VudGVyTm9ybWFsTG9jYXRpb24iLCJnZXRTdHJ1Y3R1cmVSb3RhdGlvbiIsIk5vbmUiLCJSb3RhdGU5MCIsIlJvdGF0ZTE4MCIsIlJvdGF0ZTI3MCIsImNhcmRpbmFsRGlyZWN0aW9ucyIsInJvdGF0aW9uRGVncmVlTWFwIiwibm9ydGgiLCJzb3V0aCIsImVhc3QiLCJ3ZXN0IiwiZGlyZWN0aW9uTWFwIiwiYmVkRGlyZWN0aW9uTWFwIiwiaXNFcXVhbCIsImEiLCJiIiwidG9TdGF0ZSJdLCJtYXBwaW5ncyI6IkFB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
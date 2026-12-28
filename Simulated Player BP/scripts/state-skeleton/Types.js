export var ExitType;
(function (ExitType) {
    /** Exit because transitioning to another state */ ExitType[ExitType["Standard"] = 0] = "Standard";
    /** Exit because entity has been removed from the world */ ExitType[ExitType["Remove"] = 1] = "Remove";
    /** Exit because the world is shutting down */ ExitType[ExitType["Shutdown"] = 2] = "Shutdown";
})(ExitType || (ExitType = {}));
 // #endregion
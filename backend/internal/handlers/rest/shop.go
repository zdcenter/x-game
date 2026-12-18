package rest

import (
	"github.com/gofiber/fiber/v3"
	"github.com/x-game/backend/internal/service"
	"github.com/x-game/backend/pkg/middleware"
)

// GetShopItems returns available frames and titles
func GetShopItems(c fiber.Ctx) error {
	userID, _ := middleware.GetUserID(c)

	catalog, err := service.GetShopCatalog(userID)
	if err != nil {
		return c.Status(fiber.StatusInternalServerError).JSON(fiber.Map{"error": err.Error()})
	}
	return c.JSON(catalog)
}

type ShopActionReq struct {
	ItemID   string `json:"item_id"`
	ItemType string `json:"item_type"` // "frame" or "title"
}

// BuyShopItem handles purchasing a cosmetic item
func BuyShopItem(c fiber.Ctx) error {
	userID, ok := middleware.GetUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req ShopActionReq
	if err := c.Bind().Body(&req); err != nil || req.ItemID == "" || req.ItemType == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	user, err := service.BuyShopItem(userID, req.ItemID, req.ItemType)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"user":    user,
	})
}

// EquipShopItem handles equipping an unlocked item
func EquipShopItem(c fiber.Ctx) error {
	userID, ok := middleware.GetUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req ShopActionReq
	if err := c.Bind().Body(&req); err != nil || req.ItemID == "" || req.ItemType == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	user, err := service.EquipShopItem(userID, req.ItemID, req.ItemType)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": err.Error()})
	}

	return c.JSON(fiber.Map{
		"success": true,
		"user":    user,
	})
}

type ConsumeCoinsReq struct {
	Action string `json:"action"` // "hint" | "revive" | "streak_freeze"
}

// ConsumeCoins handles consuming brain coins for in-game perks
func ConsumeCoins(c fiber.Ctx) error {
	userID, ok := middleware.GetUserID(c)
	if !ok {
		return c.Status(fiber.StatusUnauthorized).JSON(fiber.Map{"error": "Unauthorized"})
	}

	var req ConsumeCoinsReq
	if err := c.Bind().Body(&req); err != nil || req.Action == "" {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{"error": "Invalid request payload"})
	}

	user, cost, err := service.ConsumeCoins(userID, req.Action)
	if err != nil {
		return c.Status(fiber.StatusBadRequest).JSON(fiber.Map{
			"error":    err.Error(),
			"required": cost,
		})
	}

	return c.JSON(fiber.Map{
		"success":     true,
		"action":      req.Action,
		"consumed":    cost,
		"brain_coins": user.BrainCoins,
		"user":        user,
	})
}


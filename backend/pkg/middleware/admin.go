package middleware

import (
	"github.com/gofiber/fiber/v3"
	"github.com/x-game/backend/internal/domain"
)

func AdminProtected() fiber.Handler {
	return func(c fiber.Ctx) error {
		role := c.Locals("role")
		roleStr, ok := role.(string)
		if !ok || roleStr != string(domain.RoleAdmin) {
			return c.Status(fiber.StatusForbidden).JSON(fiber.Map{"error": "Access denied: Admins only"})
		}

		return c.Next()
	}
}

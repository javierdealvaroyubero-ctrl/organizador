-- Categoría «Festivo» para los usuarios que ya existían (los nuevos la reciben al crearse).
INSERT INTO "categories" ("user_id", "key", "name", "color", "sort_order")
SELECT u."id", 'festivo', 'Festivo', '#9CA3AF', 8 FROM "users" u
WHERE NOT EXISTS (SELECT 1 FROM "categories" c WHERE c."user_id" = u."id" AND c."key" = 'festivo');

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from database import get_db
import models
import security

router = APIRouter(prefix="/api/stats", tags=["stats"])


@router.get("")
def get_stats(
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    todos = (
        db.query(models.Todo)
        .filter(models.Todo.user_id == current_user.id)
        .all()
    )
    cats = (
        db.query(models.Category)
        .filter(models.Category.user_id == current_user.id)
        .all()
    )

    total     = len(todos)
    completed = sum(1 for t in todos if t.is_completed)

    cat_map = {
        c.id: {"name": c.name, "color": c.color, "total": 0, "completed": 0}
        for c in cats
    }
    uncategorized = {"name": "미분류", "color": "#a0afc5", "total": 0, "completed": 0}

    for todo in todos:
        if todo.category_id and todo.category_id in cat_map:
            cat_map[todo.category_id]["total"] += 1
            if todo.is_completed:
                cat_map[todo.category_id]["completed"] += 1
        else:
            uncategorized["total"] += 1
            if todo.is_completed:
                uncategorized["completed"] += 1

    by_category = [v for v in cat_map.values() if v["total"] > 0]
    if uncategorized["total"] > 0:
        by_category.append(uncategorized)

    return {
        "total":       total,
        "completed":   completed,
        "by_category": by_category,
    }

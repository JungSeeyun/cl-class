from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session
from sqlalchemy import extract, func
from typing import List, Optional
from datetime import date

from database import get_db
import models
import schemas
import security

router = APIRouter(prefix="/api/todos", tags=["todos"])


@router.get("/dates", response_model=List[str])
def get_todo_dates(
    month: str = Query(..., description="YYYY-MM 형식"),
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    year, mon = month.split("-")
    dates = (
        db.query(models.Todo.due_date)
        .filter(
            models.Todo.user_id == current_user.id,
            models.Todo.due_date.isnot(None),
            extract("year", models.Todo.due_date) == int(year),
            extract("month", models.Todo.due_date) == int(mon),
        )
        .distinct()
        .all()
    )
    return [str(d[0]) for d in dates]


@router.get("", response_model=List[schemas.TodoResponse])
def get_todos(
    due_date: Optional[date] = Query(None),
    category_id: Optional[int] = Query(None),
    is_completed: Optional[bool] = Query(None),
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(models.Todo).filter(models.Todo.user_id == current_user.id)

    if due_date:
        query = query.filter(models.Todo.due_date == due_date)
    if category_id is not None:
        query = query.filter(models.Todo.category_id == category_id)
    if is_completed is not None:
        query = query.filter(models.Todo.is_completed == is_completed)

    return query.order_by(models.Todo.sort_order.asc(), models.Todo.created_at.asc()).all()


@router.post("", response_model=schemas.TodoResponse)
def create_todo(
    todo_data: schemas.TodoCreate,
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    max_order = (
        db.query(func.max(models.Todo.sort_order))
        .filter(models.Todo.user_id == current_user.id)
        .scalar()
    ) or 0

    todo = models.Todo(
        user_id=current_user.id,
        title=todo_data.title,
        description=todo_data.description,
        category_id=todo_data.category_id,
        due_date=todo_data.due_date,
        sort_order=max_order + 10,
    )
    db.add(todo)
    db.commit()
    db.refresh(todo)
    return todo


@router.put("/{todo_id}", response_model=schemas.TodoResponse)
def update_todo(
    todo_id: int,
    todo_data: schemas.TodoUpdate,
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    todo = db.query(models.Todo).filter(
        models.Todo.id == todo_id,
        models.Todo.user_id == current_user.id,
    ).first()
    if not todo:
        raise HTTPException(status_code=404, detail="할 일을 찾을 수 없습니다")

    for field, value in todo_data.model_dump(exclude_unset=True).items():
        setattr(todo, field, value)

    db.commit()
    db.refresh(todo)
    return todo


@router.delete("/{todo_id}")
def delete_todo(
    todo_id: int,
    current_user: models.User = Depends(security.get_current_user),
    db: Session = Depends(get_db),
):
    todo = db.query(models.Todo).filter(
        models.Todo.id == todo_id,
        models.Todo.user_id == current_user.id,
    ).first()
    if not todo:
        raise HTTPException(status_code=404, detail="할 일을 찾을 수 없습니다")

    db.delete(todo)
    db.commit()
    return {"message": "할 일이 삭제되었습니다"}
